/**
 * A template's start form: what the type asks for at its start (`inputs`), its ready-made start requests (`templates`)
 * and, for a template on several bases, which one to make. All of it goes into one prompt (start-prompt.ts), shown at
 * the end as it is filled in. Copy copies that prompt for the person's agent; Start makes the artifact, with that same
 * prompt as its first request to the agent the person hands it to (`create(typeId, start)`, {@link StartRequest}).
 *
 * As little as it takes to start is on screen ({@link startFormLayout}): the material, what to make, the language (the
 * type's own field for it when it has one) and a line for anything else. The type's other inputs, which have their
 * defaults, wait under More options, which says what they are set to. Copy never waits for a required input: the prompt
 * then has the agent ask for it. Start does.
 *
 * A tile or a gallery card whose type needs one (`needsStartForm`, start-form.ts) opens this through the store's
 * `begin` instead of making the artifact at once. Its controls ({@link StartFields}, {@link useStartForm}) are also the
 * form of an official template's install-and-start dialog (gallery/TemplateUse.tsx), drawn from the marketplace's
 * listing before the template is installed.
 *
 * On a narrow page (a side panel) the form takes the whole page: back, the name (and Official for an official
 * template's), its picture, what it is and what it is based on, the fields and the prompt, then Copy and Start at the
 * foot.
 *
 * Every word the type's publisher wrote (names, labels, placeholders, help, choices) is shown as text, cut to its limit
 * (start-form.ts): React puts it in as text, never as HTML. A `source` input is one box: type or paste text or an
 * address, or drop files on it (or pick them); a `files` input takes files only. The files become part of the artifact.
 */
import { useId, useMemo, useRef, useState, type Dispatch, type DragEvent, type ReactNode, type SetStateAction } from 'react';
import { START_FILE_LIMITS, TEMPLATE_LIMITS } from '@openartifactsai/protocol';
import type { StartRequest } from '../store.ts';
import type { TypeTile } from '../library/routes.ts';
import { usePageEnv } from '../env.tsx';
import { isKey, type Translate } from '../i18n.ts';
import { PROMPT_LANGUAGES, readPromptLanguage, rememberedLanguageOption, saveLanguageOption, savePromptLanguage, type PromptLanguage } from '../languages.ts';
import { Doodle, Icon, ICON, TileIcon, tileLook, TypeIcon, typeStyle } from '../look.tsx';
import { usePage } from '../store.ts';
import { basedOnText, CardArt, OfficialMark } from '../gallery/TemplateCard.tsx';
import { cardTypeUrl, tileTypeUrl } from '../gallery/template-prompt.ts';
import { baseLeftToAgent, fileSizeText, initialStartForm, selectStartPrompt, startFilesOf, startFormLayout, startFormProblems, startFormView, startRequestOf, type StartField, type StartFormState, type StartFormView, type StartProblem } from '../start-form.ts';
import { baseName, startPromptText } from '../start-prompt.ts';
import { Dialog } from './Dialog.tsx';
import { CopyPrompt } from './PromptBox.tsx';
import { PanelBar, useNarrow } from './Panel.tsx';
import { sentences } from '../narrow.ts';

export interface StartDialogProps {
  tile: TypeTile;
  /** What the form opens with (something filled in already); the form's own defaults without it. */
  initial?: StartFormState | null;
  /** Makes the artifact with what was filled in (the store's `create(tile.id, start)`). */
  onStart: (start: StartRequest) => void;
  onClose: () => void;
}

/** A start form's state: what is filled in, the prompt it makes, what keeps it from being sent, and whether the person has tried to send it. */
export interface StartFormHandle {
  view: StartFormView;
  state: StartFormState;
  setState: Dispatch<SetStateAction<StartFormState>>;
  /** The template's address, which the prompt names it by. */
  url: string;
  /** What Copy copies and Start sends. */
  prompt: string;
  problems: Record<string, StartProblem>;
  tried: boolean;
  /** Whether More options is open. */
  more: boolean;
  setMore(open: boolean): void;
  /**
   * The person sends it: the problems show from now on, and when there are some the keyboard goes to the first field
   * that keeps it back (in `root`). Answers whether it may be sent.
   */
  send(root: HTMLElement | null): boolean;
}

/** `view`'s form as it opens: its defaults, in the language this browser remembers (for this template, or for prompts). */
function openedForm(view: StartFormView, url: string): StartFormState {
  const state = initialStartForm(view);
  const own = startFormLayout(view).language;
  if (!own) return { ...state, language: readPromptLanguage() };
  const option = rememberedLanguageOption(url, own.options ?? []);
  return option === null ? state : { ...state, values: { ...state.values, [own.id]: option } };
}

/** The state of the form of `view`, a template at `url`, opened with `initial` when given (else as {@link openedForm}). */
export function useStartForm(view: StartFormView, url: string, t: Translate, initial?: StartFormState | null): StartFormHandle {
  const [state, setState] = useState<StartFormState>(() => initial ?? openedForm(view, url));
  // Problems show once the person has tried to start: not while they are still filling the form in.
  const [tried, setTried] = useState(false);
  const [more, setMore] = useState(false);
  const problems = startFormProblems(view, state);
  return {
    view,
    state,
    setState,
    url,
    prompt: startPromptText(t, view, state, url),
    problems,
    tried,
    more,
    setMore,
    send(root) {
      setTried(true);
      const { main, language, more: rest } = startFormLayout(view);
      const first = [...main, ...(language ? [language] : []), ...rest].find((field) => problems[field.id]);
      if (!first) return true;
      const control = root?.querySelector<HTMLElement>(`[data-input="${first.id}"]`);
      // One under More options shows itself first: a closed one takes no keyboard.
      const closed = control?.closest('details');
      if (closed) closed.open = true;
      control?.focus();
      return false;
    },
  };
}

/** What More options is set to, in one line, while it is closed. */
function moreText(t: Translate, view: StartFormView, state: StartFormState): string {
  const layout = startFormLayout(view);
  const said = layout.more.map((field) => {
    const value = state.values[field.id];
    if (field.type === 'boolean') return value === true ? field.label : '';
    if (typeof value === 'string' && value.trim()) return `${field.label}${t('start.colon')}${field.optionNames?.[value] ?? value.trim()}`;
    return state.files[field.id]?.length ? `${field.label}${t('start.colon')}${state.files[field.id]!.map((file) => file.name).join(', ')}` : field.label;
  });
  const base = state.base ? baseName(t, state.base) : baseLeftToAgent(view, state.prompt) ? t('start.baseAuto') : '';
  return [layout.base === 'more' && base ? `${t('start.base')}${t('start.colon')}${base}` : '', ...said].filter(Boolean).join(' · ');
}

/** The form's controls, and at their end the prompt they make. `hint`: what Copy and Start do with it. */
export function StartFields({ form, t, hint }: { form: StartFormHandle; t: Translate; hint: string }) {
  const { view, state, setState, problems, tried } = form;
  const id = useId();
  const layout = startFormLayout(view);
  const setValue = (field: string, value: string | boolean) => setState((s) => ({ ...s, values: { ...s.values, [field]: value } }));
  const addFiles = (field: string, list: FileList | readonly File[] | null) => {
    const added = [...(list ?? [])];
    if (added.length) setState((s) => ({ ...s, files: { ...s.files, [field]: [...(s.files[field] ?? []), ...added] } }));
  };
  const dropFile = (field: string, index: number) => setState((s) => ({ ...s, files: { ...s.files, [field]: (s.files[field] ?? []).filter((_, i) => i !== index) } }));
  const show = (field: StartField, onValue = (value: string | boolean) => setValue(field.id, value)) => (
    <Field
      key={field.id}
      field={field}
      t={t}
      value={state.values[field.id]}
      files={state.files[field.id] ?? []}
      problem={tried ? problems[field.id] : undefined}
      onValue={onValue}
      onFiles={(list) => addFiles(field.id, list)}
      onDropFile={(index) => dropFile(field.id, index)}
    />
  );
  const base = (
    <div className="oa-start-field">
      <label className="oa-field-label" htmlFor={`${id}-base`}>
        {t('start.base')}
      </label>
      <select id={`${id}-base`} className="oa-start-select" data-testid="start-base" value={state.base ?? ''} onChange={(event) => setState((s) => ({ ...s, base: event.target.value || null }))}>
        {baseLeftToAgent(view, state.prompt) && <option value="">{t('start.baseAuto')}</option>}
        {view.bases.map((b) => (
          <option key={b} value={b}>
            {baseName(t, b)}
          </option>
        ))}
      </select>
    </div>
  );
  const more = layout.more.length > 0 || layout.base === 'more';
  const note = (
    <div className="oa-start-field">
      <label className="oa-field-label" htmlFor={`${id}-note`}>
        {t(layout.bare ? 'start.what' : 'start.extra')}
      </label>
      <textarea
        id={`${id}-note`}
        className="oa-start-text"
        data-testid="start-note"
        rows={layout.bare ? 2 : 1}
        value={state.note}
        placeholder={layout.bare ? undefined : t('start.extraPlaceholder')}
        maxLength={TEMPLATE_LIMITS.value}
        onChange={(event) => setState((s) => ({ ...s, note: event.target.value }))}
      />
    </div>
  );
  return (
    <>
      {layout.bare && note}
      {layout.main.map((field) => show(field))}
      <div className="oa-start-row">
        {view.prompts.length > 1 && (
          <div className="oa-start-field">
            <label className="oa-field-label" htmlFor={`${id}-prompt`}>
              {t('start.prompt')}
            </label>
            <select id={`${id}-prompt`} className="oa-start-select" data-testid="start-prompts" value={state.prompt ?? ''} onChange={(event) => setState((s) => selectStartPrompt(view, s, event.target.value))}>
              {view.prompts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {layout.base === 'main' && base}
        {layout.language ? (
          // Its choice says enough beside the others; the publisher's help is for a field on its own.
          show({ ...layout.language, help: undefined }, (value) => {
            setValue(layout.language!.id, value);
            saveLanguageOption(form.url, String(value));
          })
        ) : (
          <div className="oa-start-field">
            <label className="oa-field-label" htmlFor={`${id}-language`}>
              {t('start.language')}
            </label>
            <select
              id={`${id}-language`}
              className="oa-start-select"
              data-testid="start-language"
              value={state.language}
              onChange={(event) => {
                const language = event.target.value as PromptLanguage;
                setState((s) => ({ ...s, language }));
                savePromptLanguage(language);
              }}
            >
              <option value="">{t('start.languageAuto')}</option>
              {Object.entries(PROMPT_LANGUAGES).map(([code, name]) => (
                <option key={code} value={code} lang={code}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {!layout.bare && note}
      {more && (
        <details className="oa-start-more" data-testid="start-more" open={form.more} onToggle={(event) => form.setMore(event.currentTarget.open)}>
          <summary>
            <span className="oa-start-more-title">{t('start.more')}</span>
            <span className="oa-start-more-now" data-testid="start-more-now" dir="auto">
              {moreText(t, view, state)}
            </span>
          </summary>
          {layout.base === 'more' && base}
          {layout.more.map((field) => show(field))}
        </details>
      )}
      <section className="oa-prompt oa-start-preview" data-testid="start-prompt" aria-labelledby={`${id}-preview`} data-no-autofocus="true">
        <h3 id={`${id}-preview`} className="oa-prompt-title">
          {t('start.promptTitle')}
        </h3>
        <pre className="oa-start-prompt" data-testid="start-prompt-text" dir="auto" tabIndex={0} aria-labelledby={`${id}-preview`}>
          {form.prompt}
        </pre>
        <p className="oa-prompt-hint" data-testid="start-prompt-hint">
          {startFilesOf(view, state).length ? t('start.filesNotCopied') : hint}
        </p>
      </section>
    </>
  );
}

/** The form itself. */
export function StartDialog({ tile, initial, onStart, onClose }: StartDialogProps) {
  const { t, api } = usePageEnv();
  const lang = t('time.locale');
  const view = useMemo(() => startFormView(tile, lang), [tile, lang]);
  const card = usePage((s) => (s.startCard?.local?.id === tile.id || s.startCard?.id === tile.id ? s.startCard : null));
  const form = useStartForm(view, (card && cardTypeUrl(card)) ?? tileTypeUrl(tile), t, initial);
  const root = useRef<HTMLFormElement>(null);
  const narrow = useNarrow();
  const copyPrompt = usePage((s) => s.copyPrompt);
  const fields = <StartFields form={form} t={t} hint={t('start.promptHint')} />;
  const copy = <CopyPrompt text={form.prompt} label={t('start.copy')} t={t} onCopy={(text) => copyPrompt(text)} />;
  const submit = (
    <button type="submit" className="oa-btn" data-primary="true" data-testid="start-submit">
      {t('start.submit')}
    </button>
  );
  const start = () => {
    if (form.send(root.current)) onStart(startRequestOf(view, form.state, form.prompt));
  };

  if (narrow) {
    const base = tile.base?.find((id) => id) ?? null;
    const art = base ?? tile.id;
    const line = sentences([view.about, tile.base?.length ? t('template.lineInstalled', { based: basedOnText(tile.base, t) }) : '']);
    return (
      <Dialog label={t('start.title', { name: view.name })} onClose={onClose} wide panel testId="start-dialog">
        <form
          ref={root}
          className="oa-start"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            start();
          }}
        >
          <PanelBar title={view.name} onBack={onClose} t={t} mark={card?.source.kind === 'marketplace' && card.source.official ? <OfficialMark t={t} /> : null} />
          <div className="oa-pbody">
            <div className="oa-ppic">
              {card && card.images.length > 0 ? (
                <CardArt card={card} size={40} />
              ) : (
                <span className="oa-ppic-art" style={typeStyle(art)}>
                  <Doodle type={art} />
                  <TypeIcon type={art} size={40} />
                </span>
              )}
            </div>
            {line && (
              <p className="oa-pline" data-testid="panel-line" dir="auto">
                {line}
              </p>
            )}
            {fields}
          </div>
          <footer className="oa-pfoot" data-buttons="row">
            {copy}
            {submit}
          </footer>
        </form>
      </Dialog>
    );
  }

  return (
    <Dialog label={t('start.title', { name: view.name })} onClose={onClose} wide testId="start-dialog">
      <form
        ref={root}
        className="oa-start"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          start();
        }}
      >
        <div className="oa-dialog-head">
          <span className="oa-glyph" style={typeStyle(tileLook(tile))}>
            <TileIcon tile={tile} size={20} src={tile.icon && api.typeIconUrl ? api.typeIconUrl(tile.id) : null} />
          </span>
          <h2>{view.name}</h2>
        </div>
        <div className="oa-start-body">
          {view.about && <p className="oa-start-about">{view.about}</p>}
          {fields}
        </div>
        <div className="oa-dialog-actions">
          <button type="button" className="oa-btn" onClick={onClose}>
            {t('dialog.cancel')}
          </button>
          {copy}
          {submit}
        </div>
      </form>
    </Dialog>
  );
}

/** One input: its label (and whether it is required), the control its kind takes, its help, and what keeps it back. */
function Field({ field, t, value, files, problem, onValue, onFiles, onDropFile }: {
  field: StartField;
  t: Translate;
  value: string | boolean | undefined;
  files: readonly File[];
  problem: string | undefined;
  onValue(value: string | boolean): void;
  onFiles(list: FileList | readonly File[] | null): void;
  onDropFile(index: number): void;
}) {
  const id = `oa-start-${field.id}`;
  const described = [field.help ? `${id}-help` : '', problem ? `${id}-problem` : ''].filter(Boolean).join(' ') || undefined;
  const common = {
    id,
    'data-input': field.id,
    'aria-describedby': described,
    ...(problem ? { 'aria-invalid': true as const } : {}),
    ...(field.required ? { 'aria-required': true as const } : {}),
  };
  const text = typeof value === 'string' ? value : '';
  const label = (
    <>
      {field.label}
      {field.required && <span className="oa-start-required"> {t('start.requiredMark')}</span>}
    </>
  );
  let control: ReactNode;
  switch (field.type) {
    case 'boolean':
      return (
        <div className="oa-start-field" data-field={field.id}>
          <label className="oa-start-check">
            <input type="checkbox" {...common} checked={value === true} onChange={(event) => onValue(event.target.checked)} />
            <span>{label}</span>
          </label>
          <FieldNotes id={id} help={field.help} problem={problem} t={t} />
        </div>
      );
    case 'select':
      control = (
        <select {...common} className="oa-start-select" value={text} onChange={(event) => onValue(event.target.value)}>
          {!field.required && <option value="">{t('start.none')}</option>}
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {field.optionNames?.[option] ?? option}
            </option>
          ))}
        </select>
      );
      break;
    case 'longtext':
      control = <textarea {...common} className="oa-start-text" rows={3} value={text} placeholder={field.placeholder} maxLength={TEMPLATE_LIMITS.value} onChange={(event) => onValue(event.target.value)} />;
      break;
    case 'files':
      control = <Files field={field} files={files} t={t} onFiles={onFiles} onDropFile={onDropFile} common={common} />;
      break;
    case 'source':
      control = (
        <Files field={field} files={files} t={t} onFiles={onFiles} onDropFile={onDropFile}>
          <textarea {...common} className="oa-start-text" rows={2} value={text} placeholder={field.placeholder ?? t('start.sourcePlaceholder')} maxLength={TEMPLATE_LIMITS.value} onChange={(event) => onValue(event.target.value)} />
        </Files>
      );
      break;
    default:
      control = (
        <input
          {...common}
          type={field.type === 'url' ? 'url' : 'text'}
          value={text}
          placeholder={field.placeholder}
          maxLength={TEMPLATE_LIMITS.value}
          autoComplete="off"
          spellCheck={field.type !== 'url'}
          onChange={(event) => onValue(event.target.value)}
        />
      );
  }
  return (
    <div className="oa-start-field" data-field={field.id}>
      {field.type === 'files' ? <span className="oa-field-label" id={`${id}-label`}>{label}</span> : <label className="oa-field-label" htmlFor={id}>{label}</label>}
      {control}
      <FieldNotes id={id} help={field.help} problem={problem} t={t} />
    </div>
  );
}

function FieldNotes({ id, help, problem, t }: { id: string; help?: string; problem?: string; t: Translate }) {
  return (
    <>
      {help && (
        <p id={`${id}-help`} className="oa-start-help">
          {help}
        </p>
      )}
      {problem && isKey(problem) && (
        <p id={`${id}-problem`} className="oa-field-error" role="alert">
          {t(problem, { files: String(START_FILE_LIMITS.files), size: `${START_FILE_LIMITS.bytes / 1024 / 1024} MB` })}
        </p>
      )}
    </>
  );
}

/**
 * Where files go: a drop zone with an Add files button and the files added, each with Remove. For a `source` input the
 * text box inside it takes the drop too.
 */
function Files({ field, files, t, onFiles, onDropFile, children, common }: {
  field: StartField;
  files: readonly File[];
  t: Translate;
  onFiles(list: FileList | readonly File[] | null): void;
  onDropFile(index: number): void;
  children?: ReactNode;
  /** The `files` input's own attributes (its id, what describes it), on its Add files button. */
  common?: Record<string, unknown>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const carriesFiles = (event: DragEvent) => [...event.dataTransfer.types].includes('Files');
  return (
    <div
      className="oa-start-drop"
      data-over={over ? 'true' : undefined}
      data-testid={`start-drop-${field.id}`}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setOver(false);
        onFiles(event.dataTransfer.files);
      }}
    >
      {children}
      <div className="oa-start-drop-row">
        <button
          type="button"
          className="oa-btn"
          {...(common ?? {})}
          aria-labelledby={common ? `oa-start-${field.id}-label oa-start-${field.id}-add` : undefined}
          onClick={() => picker.current?.click()}
        >
          <Icon d={ICON.plus} />
          <span id={`oa-start-${field.id}-add`}>{t('start.addFiles')}</span>
        </button>
        <span className="oa-start-drop-hint">{t(field.type === 'source' ? 'start.dropSource' : 'start.dropFiles')}</span>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          data-testid={`start-files-${field.id}`}
          onChange={(event) => {
            onFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </div>
      {files.length > 0 && (
        <ul className="oa-start-files">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`}>
              <span className="oa-start-file-name">{file.name}</span>
              <span className="oa-start-file-size">{fileSizeText(file.size)}</span>
              <button type="button" className="oa-start-remove" aria-label={t('start.removeFile', { name: file.name })} onClick={() => onDropFile(index)}>
                <Icon d={ICON.clear} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
