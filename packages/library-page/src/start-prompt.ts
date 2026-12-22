/**
 * The prompt a start form makes: the template by name and address, then a line for each thing filled in, in the order
 * the form has them. The dialog shows it as it is filled in; Copy copies it for an agent, and Start sends it as the
 * new artifact's first request (`StartRequest.request`), so both give an agent the same words. It is in the page's
 * language: the person reads it before it goes anywhere.
 *
 * It names what is picked, and leaves out what the agent gets with the template: a start prompt by its name and id
 * (`[brief]`), whose own words a create answers (`start_prompts`), and the daemon adds for an artifact made already.
 * A choice shown under a translated name has its value beside it, which is what the template's instructions call it.
 */
import type { Translate } from './i18n.ts';
import { isKey } from './i18n.ts';
import { isAutoLanguage, PROMPT_LANGUAGES } from './languages.ts';
import { startFilePaths, startFormLayout, startFormProblems, type StartField, type StartFormState, type StartFormView } from './start-form.ts';

/** A built-in type's name in the page's words, else its id. */
export function baseName(t: Translate, id: string): string {
  const key = `type.${id}`;
  return isKey(key) ? t(key) : id;
}

/** A choice as the prompt says it: its name, and its value in brackets when that reads differently. */
function choiceText(field: StartField, value: string): string {
  const name = field.optionNames?.[value] ?? value;
  return name.toLowerCase() === value.toLowerCase() ? name : `${name} (${value})`;
}

/** What a field says in the prompt; empty: nothing. A default the person took away is said, or the agent would go by it. */
function fieldText(t: Translate, field: StartField, state: StartFormState, paths: readonly string[]): string {
  const value = state.values[field.id];
  if (field.type === 'boolean') return value === true ? t('start.yes') : field.default === true ? t('start.no') : '';
  const text = typeof value === 'string' ? value.trim() : '';
  const said = field.type === 'select' && text ? choiceText(field, text) : text;
  const files = paths.join(', ');
  if (said && files) return said.includes('\n') ? `${said}\n${files}` : `${said}, ${files}`;
  return said || files || (typeof field.default === 'string' && field.default.trim() ? t('start.none') : '');
}

/** One line of the prompt; a value of several lines goes under its label, set in. */
function line(t: Translate, label: string, value: string): string {
  const colon = t('start.colon');
  return value.includes('\n') ? `- ${label}${colon.trimEnd()}\n${value.split('\n').map((l) => (l ? `    ${l}` : '')).join('\n')}` : `- ${label}${colon}${value}`;
}

/** The prompt of `view` filled in as `state`, for the template at `url`. */
export function startPromptText(t: Translate, view: StartFormView, state: StartFormState, url: string): string {
  const layout = startFormLayout(view);
  const paths = startFilePaths(view, state);
  const lines: string[] = [];
  const put = (label: string, value: string) => {
    if (value) lines.push(line(t, label, value));
  };
  const field = (f: StartField) => put(f.label, fieldText(t, f, state, paths[f.id] ?? []));

  const prompt = view.prompts.length > 1 ? view.prompts.find((p) => p.id === state.prompt) : undefined;
  if (prompt) put(t('start.prompt'), `${prompt.name} [${prompt.id}]`);
  // The agent that makes the artifact gives the base itself, before it reads what the start prompt picks.
  if (state.base) put(t('start.base'), `${baseName(t, state.base)} (base: ${state.base})`);
  const note = state.note.trim();
  if (layout.bare) put(t('start.what'), note);
  for (const f of layout.main) field(f);
  if (layout.language) {
    const picked = state.values[layout.language.id];
    if (typeof picked === 'string' && isAutoLanguage(picked)) put(layout.language.label, t('start.languageRule'));
    else field(layout.language);
  } else put(t('start.language'), state.language ? t('start.languageAll', { language: PROMPT_LANGUAGES[state.language] }) : t('start.languageRule'));
  for (const f of layout.more) field(f);
  if (!layout.bare) put(t('start.also'), note);
  const problems = startFormProblems(view, state);
  const missing = view.fields.filter((f) => problems[f.id] === 'start.needed').map((f) => f.label);
  put(t('start.askMe'), (layout.bare && !note ? [t('start.what')] : missing).join(', '));
  const files = Object.values(paths).some((list) => list.length > 0);
  return [t('start.use', { name: view.name, url }), '', ...lines, ...(files ? ['', t('start.filesWhere')] : [])].join('\n');
}
