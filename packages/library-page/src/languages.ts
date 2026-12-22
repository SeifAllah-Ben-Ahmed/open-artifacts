/**
 * The languages a template's prompt can ask for: the ones offered by name, how a template's own list of languages
 * ("Simplified Chinese", "简体中文") is read, and what this browser remembers of what the person picked.
 */

/** The languages offered, each by its own name. The person can name any other one in their request. */
export const PROMPT_LANGUAGES = {
  'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語', ko: '한국어',
  es: 'Español', fr: 'Français', de: 'Deutsch', 'pt-BR': 'Português (Brasil)', ru: 'Русский',
} as const;
/** One of {@link PROMPT_LANGUAGES}, or `''`: the one the person usually uses. */
export type PromptLanguage = keyof typeof PROMPT_LANGUAGES | '';

/** What a template may call a language in its options, in lower case: enough to know a list of languages by. */
const NAMES: Record<string, readonly string[]> = {
  'zh-CN': ['simplified chinese', 'chinese (simplified)', 'chinese', 'mandarin', '简体中文', '中文', '中文（简体）', '中文(简体)', '简中', 'zh', 'zh-cn', 'zh-hans'],
  'zh-TW': ['traditional chinese', 'chinese (traditional)', '繁体中文', '繁體中文', '中文（繁体）', '中文（繁體）', '繁中', 'zh-tw', 'zh-hk', 'zh-hant'],
  en: ['english', 'american english', 'british english', '英文', '英语', '英語', 'en', 'en-us', 'en-gb'],
  ja: ['japanese', '日本語', '日语', '日文', '日語', 'ja', 'ja-jp'],
  ko: ['korean', '한국어', '韩语', '韩文', '韓語', '韓文', 'ko', 'ko-kr'],
  es: ['spanish', 'español', 'espanhol', '西班牙语', '西班牙語', 'es', 'es-es', 'es-419'],
  fr: ['french', 'français', '法语', '法文', '法語', 'fr', 'fr-fr'],
  de: ['german', 'deutsch', '德语', '德文', '德語', 'de', 'de-de'],
  'pt-BR': ['portuguese', 'brazilian portuguese', 'portuguese (brazil)', 'português', 'português (brasil)', '葡萄牙语', '葡萄牙語', 'pt', 'pt-br'],
  ru: ['russian', 'русский', '俄语', '俄文', '俄語', 'ru', 'ru-ru'],
  it: ['italian', 'italiano', '意大利语', '義大利語', 'it'],
  ar: ['arabic', 'العربية', '阿拉伯语', '阿拉伯語', 'ar'],
  hi: ['hindi', 'हिन्दी', '印地语', 'hi'],
  id: ['indonesian', 'bahasa indonesia', '印尼语', '印尼語', 'id'],
  vi: ['vietnamese', 'tiếng việt', '越南语', '越南語', 'vi'],
  th: ['thai', 'ไทย', '泰语', '泰語', 'th'],
  tr: ['turkish', 'türkçe', '土耳其语', 'tr'],
  pl: ['polish', 'polski', '波兰语', 'pl'],
  nl: ['dutch', 'nederlands', '荷兰语', 'nl'],
  uk: ['ukrainian', 'українська', '乌克兰语', 'uk'],
};

/** The language an option names (its code), or null for one that names none ("Match my language"). */
export function languageCode(option: string): string | null {
  const name = option.trim().toLowerCase();
  return Object.keys(NAMES).find((code) => NAMES[code]!.includes(name)) ?? null;
}

/** Whether an option leaves the language to the agent ("Match my language", "Auto", "跟随我的语言"). */
export const isAutoLanguage = (option: string): boolean => languageCode(option) === null && /\b(auto|automatic|match|my)\b|自动|自動|跟随|跟隨|我的/i.test(option);

const LANGUAGE_KEY = 'open-artifacts.template-prompt.language';
/** The choice made in a template's own language field, by the template's address: "Translate into" is not a preference for every other one. */
const OWN_LANGUAGE_KEY = 'open-artifacts.template-prompt.own-language';
const OWN_LANGUAGE_MAX = 50;

export function readPromptLanguage(): PromptLanguage {
  try {
    const value = localStorage.getItem(LANGUAGE_KEY);
    if (value && Object.hasOwn(PROMPT_LANGUAGES, value)) return value as PromptLanguage;
  } catch {
    // Storage may be unavailable in an embedded library.
  }
  return '';
}

export function savePromptLanguage(language: PromptLanguage): void {
  try {
    if (language) localStorage.setItem(LANGUAGE_KEY, language);
    else localStorage.removeItem(LANGUAGE_KEY);
  } catch {
    // The selection still works for the open box.
  }
}

function ownLanguages(): Record<string, string> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(OWN_LANGUAGE_KEY) ?? '{}');
    if (kept && typeof kept === 'object' && !Array.isArray(kept)) return Object.fromEntries(Object.entries(kept).filter((e): e is [string, string] => typeof e[1] === 'string'));
  } catch {
    // Unavailable, or not what this page wrote: nothing is remembered.
  }
  return {};
}

/**
 * What a template's own language field opens on: the option picked for this template last, else the one that is the
 * language the person picked for prompts. Null: neither is offered, and the field keeps its default.
 */
export function rememberedLanguageOption(url: string, options: readonly string[]): string | null {
  const own = ownLanguages();
  if (Object.hasOwn(own, url) && options.includes(own[url]!)) return own[url]!;
  const language = readPromptLanguage();
  return (language && options.find((option) => languageCode(option) === language)) || null;
}

export function saveLanguageOption(url: string, option: string): void {
  const { [url]: _, ...others } = ownLanguages();
  try {
    localStorage.setItem(OWN_LANGUAGE_KEY, JSON.stringify(Object.fromEntries([...Object.entries(others).slice(1 - OWN_LANGUAGE_MAX), [url, option]])));
  } catch {
    // The selection still works for the open form.
  }
}
