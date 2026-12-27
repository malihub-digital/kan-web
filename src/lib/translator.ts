import {
  checkNko,
  latinToNko,
  loadPrompt,
  matchProperNouns,
  nkoToLatin,
  type CheckResult,
  type ProperNounEntry,
} from './kan-python';

export type LangCode = 'fr' | 'en' | 'fr-explicit' | 'bm-latn' | 'nqo';

export const LANGUAGES: Record<LangCode, { label: string; dir: 'ltr' | 'rtl'; short: string }> = {
  fr: { label: 'Français', dir: 'ltr', short: 'FR' },
  en: { label: 'Anglais', dir: 'ltr', short: 'EN' },
  'fr-explicit': { label: 'Français explicite', dir: 'ltr', short: 'FR-EXP' },
  'bm-latn': { label: 'Bambara latin', dir: 'ltr', short: 'BM' },
  nqo: { label: "N'Ko (Mali)", dir: 'rtl', short: 'ߒߞߏ' },
};

export interface PipelineStep {
  label: string;
  lang: LangCode;
  text: string;
  mode: 'deterministic' | 'llm';
}

export interface TranslationResult {
  translation: string;
  sourceLang: LangCode;
  targetLang: LangCode;
  mode: 'deterministic' | 'llm' | 'hybrid';
  model?: string;
  steps: PipelineStep[];
  check?: CheckResult;
  properNouns: ProperNounEntry[];
  durationMs: number;
}

async function callOpenRouter(systemPrompt: string, userMessage: string): Promise<{ text: string; model: string }> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('Le service de traduction est momentanément indisponible.');
  }
  const model = process.env.OPENROUTER_MODEL || 'google/gemini-3.8-flash';

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://kan.malihub.digital',
      'X-Title': 'Kan Sandbox - Malihub Digital',
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error(`[translator] OpenRouter ${response.status}: ${errText.slice(0, 200)}`);
    throw new Error('Le service de traduction est momentanément indisponible. Veuillez réessayer.');
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Aucune traduction n'a pu être générée. Veuillez réessayer.");
  }
  return { text: content, model: data?.model || model };
}

function formatProperNounsContext(nouns: ProperNounEntry[]): string {
  if (!nouns.length) return '';
  const lines = nouns.map((n) => `- ${n.french} → Bambara: ${n.bambara} | N'Ko: ${n.nko}`);
  return `\n\nNoms propres attestés à respecter impérativement :\n${lines.join('\n')}`;
}

export async function translateText(
  text: string,
  sourceLang: LangCode,
  targetLang: LangCode,
  options: { useExplicitPivot?: boolean } = {}
): Promise<TranslationResult> {
  const started = Date.now();
  const cleanText = text.trim();
  const properNouns = await matchProperNouns(cleanText);
  const steps: PipelineStep[] = [];

  if (!cleanText) {
    return {
      translation: '',
      sourceLang,
      targetLang,
      mode: 'deterministic',
      steps,
      properNouns: [],
      durationMs: Date.now() - started,
    };
  }

  // Même langue
  if (sourceLang === targetLang) {
    const check = targetLang === 'nqo' ? await checkNko(cleanText) : undefined;
    return {
      translation: cleanText,
      sourceLang,
      targetLang,
      mode: 'deterministic',
      steps,
      check,
      properNouns,
      durationMs: Date.now() - started,
    };
  }

  // 1. Paires 100 % déterministes (Bambara latin <-> N'Ko)
  if (sourceLang === 'bm-latn' && targetLang === 'nqo') {
    const nko = await latinToNko(cleanText);
    const check = await checkNko(nko);
    steps.push({ label: "Passage direct Latin → N'Ko", lang: 'nqo', text: nko, mode: 'deterministic' });
    return {
      translation: nko,
      sourceLang,
      targetLang,
      mode: 'deterministic',
      steps,
      check,
      properNouns,
      durationMs: Date.now() - started,
    };
  }

  if (sourceLang === 'nqo' && targetLang === 'bm-latn') {
    const latin = await nkoToLatin(cleanText);
    steps.push({ label: "Passage direct N'Ko → Latin", lang: 'bm-latn', text: latin, mode: 'deterministic' });
    return {
      translation: latin,
      sourceLang,
      targetLang,
      mode: 'deterministic',
      steps,
      properNouns,
      durationMs: Date.now() - started,
    };
  }

  // 2. Paires impliquant le LLM (OpenRouter)
  let usedModel: string | undefined;
  let workingText = cleanText;
  let workingLang: LangCode = sourceLang;

  // Si la source est en N'Ko, on commence par transcoder en Bambara latin déterministe
  if (workingLang === 'nqo') {
    workingText = await nkoToLatin(workingText);
    workingLang = 'bm-latn';
    steps.push({ label: "Passage direct N'Ko → Bambara latin", lang: 'bm-latn', text: workingText, mode: 'deterministic' });
  }

  // Si on demande Français explicite (soit comme cible, soit comme pivot vers Bambara/N'Ko)
  const shouldRunExplicit =
    targetLang === 'fr-explicit' ||
    (options.useExplicitPivot && (workingLang === 'fr' || workingLang === 'en') && (targetLang === 'bm-latn' || targetLang === 'nqo'));

  if (shouldRunExplicit && workingLang !== 'fr-explicit') {
    const explicitPrompt = await loadPrompt('francais-facile-bambara-nko.md');
    const sys = `${explicitPrompt}\n\nCONSIGNE STRICTE : Réponds UNIQUEMENT par le texte réécrit en Français explicite (prêt à traduire en bambara), sans introduction, sans explication, sans guillemets autour de la réponse.`;
    const userMsg =
      workingLang === 'en'
        ? `Traduis et réécris ce texte anglais directement en Français explicite :\n\n${workingText}`
        : `Réécris ce texte en Français explicite :\n\n${workingText}`;
    const res = await callOpenRouter(sys, userMsg);
    usedModel = res.model;
    workingText = res.text;
    workingLang = 'fr-explicit';
    steps.push({ label: 'Réécriture en Français explicite', lang: 'fr-explicit', text: workingText, mode: 'llm' });

    if (targetLang === 'fr-explicit') {
      return {
        translation: workingText,
        sourceLang,
        targetLang,
        mode: sourceLang === 'nqo' ? 'hybrid' : 'llm',
        model: usedModel,
        steps,
        properNouns,
        durationMs: Date.now() - started,
      };
    }
  }

  // Si la cible est Bambara latin ou N'Ko -> passer par Bambara latin tonal (Profil C)
  if (targetLang === 'bm-latn' || targetLang === 'nqo') {
    const bmPrompt = await loadPrompt('bambara-tonal-translation.md');
    const nounsHint = formatProperNounsContext(properNouns);
    const sys = `${bmPrompt}${nounsHint}\n\nCONSIGNE STRICTE : Réponds UNIQUEMENT par la traduction en bambara latin tonal (Profil C), sans aucun commentaire, note ou guillemet.`;
    const res = await callOpenRouter(
      sys,
      `Traduis ce texte (${LANGUAGES[workingLang].label}) en bambara latin tonal (Profil C) :\n\n${workingText}`
    );
    usedModel = res.model;
    const bmText = res.text;
    steps.push({ label: 'Traduction en Bambara latin', lang: 'bm-latn', text: bmText, mode: 'llm' });

    if (targetLang === 'bm-latn') {
      return {
        translation: bmText,
        sourceLang,
        targetLang,
        mode: 'llm',
        model: usedModel,
        steps,
        properNouns,
        durationMs: Date.now() - started,
      };
    }

    // Cible = N'Ko -> transcodage déterministe + vérification
    const nkoText = await latinToNko(bmText);
    const check = await checkNko(nkoText);
    steps.push({ label: "Passage direct Latin → N'Ko", lang: 'nqo', text: nkoText, mode: 'deterministic' });

    return {
      translation: nkoText,
      sourceLang,
      targetLang,
      mode: 'hybrid',
      model: usedModel,
      steps,
      check,
      properNouns,
      durationMs: Date.now() - started,
    };
  }

  // Sinon cible = FR ou EN
  const targetName = targetLang === 'fr' ? 'français naturel et soigné' : 'natural, clear English';
  const sys = `Tu es un traducteur expert spécialisé en bambara (bamanankan), français et anglais. Réponds UNIQUEMENT par la traduction en ${targetName}, sans explication ni guillemets.`;
  const res = await callOpenRouter(
    sys,
    `Traduis ce texte (${LANGUAGES[workingLang].label}) en ${targetName} :\n\n${workingText}`
  );
  usedModel = res.model;
  steps.push({ label: `Traduction en ${LANGUAGES[targetLang].label}`, lang: targetLang, text: res.text, mode: 'llm' });

  return {
    translation: res.text,
    sourceLang,
    targetLang,
    mode: sourceLang === 'nqo' ? 'hybrid' : 'llm',
    model: usedModel,
    steps,
    properNouns,
    durationMs: Date.now() - started,
  };
}
