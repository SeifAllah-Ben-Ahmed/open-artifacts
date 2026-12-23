/**
 * The Share button and its panel: a popover with a caret under the button, on one of a few pages. The pages behind the
 * first have Back in their title row.
 *
 * - **The first page**: who the artifact is shared with. The title row has the artifact's title, Copy link on this
 *   computer (`panelLink`), and, for those who may change them, Edit details (./ShareDetails.tsx), a page of its own.
 *   Below it, on this computer, one card per site the artifact can be shared to (./share/ShareTargets.tsx): this
 *   network first, then the official site, then the sites added here, each with the same blocks. On a site's own
 *   Shell, that site's sharing (./share/CloudShareTab.tsx). On a type server's own Shell, this network's sharing. A
 *   daemon from before sites gets its older sections (./share/legacy.tsx).
 *   The panel's foot opens the next two.
 * - **Export** and the page behind it with the rest (./share/ExportPages.tsx): the page's formats (`formats`, run with
 *   `export_format`) or a v1 page's downloads (`chrome_exports`), last the whole folder as a zip (`artifact.archive`),
 *   and on this computer the places a doc can be sent to, each with a page of its own (./share/SendTo.tsx).
 * - **Turn into** (./share/TurnInto.tsx), on this computer: asks the agent for the same content as another type. Hidden
 *   for now (`TURN_INTO_SHOWN`).
 *
 * On a site's own Shell, the title row has a gear for the owner (and a site admin): the sharing settings
 * (./share/CloudShareTab.tsx's `CloudSettings`) on a page of their own, with Back. On this
 * computer, an open site card has its own gear in its row: that card's settings (./share/CardSettings.tsx), on such a
 * page too.
 *
 * The Share button carries one mark: how many places the artifact is shared in, listed in its tooltip.
 *
 * Escape closes the confirm box (or a share's confirmation), then an open menu, then Edit details, the settings or a
 * place's page (back to the page before), then the panel.
 */

import { Popover as BasePopover } from '@base-ui/react/popover';
import { LOCAL_SITE } from '@openartifactsai/protocol';
import { Check, Download, Files, Link, Lock, Settings, Share2, TriangleAlert } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, IconButton } from '@openartifactsai/ui';
import { copyPlan } from '../../lib/share-link.ts';
import { t } from '../../lib/i18n.ts';
import { cardSettingsOffered, panelLink, sharePlaces, siteName, type SharePlace } from '../../lib/share-targets.ts';
import { command, requestExports } from '../bridge.ts';
import {
  checkWebShare,
  closeWebShareConfirm,
  copyShareLink,
  publishPanelClosed,
  refreshRemotes,
  refreshShare,
  refreshWebShare,
  shellLink,
  webSharePanelClosed,
} from '../actions.ts';
import { useMayAsk, useTitle } from '../hooks.ts';
import { closeCardSettings, closeShareConfirm, copyNetworkLink, copySiteLink, refreshShares, refreshSitesOnce, sharesOffered, sharingPanelClosed } from '../share-actions.ts';
import { DetailsButton, DetailsEditor, useDetailsRights } from './ShareDetails.tsx';
import { TURN_INTO_SHOWN, hasExportPage, isShared, offersArchive } from '../model.ts';
import { leaveSendPage, loadSend } from '../send-actions.ts';
import { maySend, targetOf } from '../send.ts';
import { exportAllowed, isExportPage, useBoot, useShell, type SharePage } from '../store.ts';
import { CardSettings } from './share/CardSettings.tsx';
import { CloudSettings, CloudShareTab, hasCloudSettings } from './share/CloudShareTab.tsx';
import { ExportPage, MorePage, moreTitle } from './share/ExportPages.tsx';
import { LanSharing, OlderShareTab } from './share/legacy.tsx';
import { LinkCopy } from './share/blocks/Links.tsx';
import { PanelHeader, StepRow } from './share/PanelRows.tsx';
import { AskBox, CopyButton, LayersContext, ROLE_NAME, type AskSpec, type Layers } from './share/parts.tsx';
import { SendPage } from './share/SendTo.tsx';
import { ShareTargets } from './share/ShareTargets.tsx';
import { TurnPage } from './share/TurnInto.tsx';

// ---- the first page -------------------------------------------------------------------------------------------------

function SharingPage() {
  const boot = useBoot();
  const { view, unsupported } = useShell((state) => state.share);
  const missing = useShell((state) => state.sharing.missing);
  if (view?.cloud) return <CloudShareTab view={view} cloud={view.cloud} />;
  if (boot.cloud) {
    // A cloud host's sharing, not loaded yet (or the host cannot share this type): no "this computer" here.
    return unsupported ? (
      <div className="mt-3">
        <p className="mb-2 mt-0 text-xs text-fg-muted">{t('cannotShareCloud', { type: boot.typeTitle })}</p>
        <CopyButton which="page" url={shellLink()} />
      </div>
    ) : (
      <div className="py-3 text-xs text-fg-muted">{t('loading')}</div>
    );
  }
  if (boot.typeServer && !boot.typeServer.sharePath) {
    const { invite, role } = boot.typeServer;
    if (role === 'owner' || !invite) {
      return <>
        <div className="mb-2 mt-[18px] text-[13px] text-fg-muted">{t(role === 'owner' ? 'onlyThisComputer' : 'yourRole', { role: role === 'owner' ? t('owner') : t(ROLE_NAME[role]) })}</div>
        {role === 'owner' && <p className="mb-2 text-xs text-fg-muted">{t('standaloneShare')}</p>}
        <CopyButton which="page" url={shellLink()} />
      </>;
    }
    // A guest passes on the invitation of their own role; the address stays in ⋯ for people who already have access.
    const plan = copyPlan({ access: 'link', address: shellLink(), choices: [{ role, usable: true, on: true, url: invite, manage: false }], picked: role });
    return (
      <LinkCopy plan={plan} which={role} copy={(which, url, place) => void copyShareLink(which, url, false, place)} places address={{ label: t('copyArtifactAddress'), url: shellLink(), which: 'page' }} />
    );
  }
  // A type server's own Shell: this network only, through its own share route.
  if (boot.typeServer) return <LanSharing view={view} unsupported={unsupported} />;
  // A daemon from before sites: its older sections.
  if (missing) return <OlderShareTab />;
  return <ShareTargets />;
}

/** The page's warning about sharing it (`shareNotice`). */
function ShareNotice() {
  const notice = useShell((state) => state.report.shareNotice);
  if (!notice) return null;
  const action = notice.action;
  return (
    <div role="note" className="mt-3 flex gap-2.5 rounded-lg border border-line bg-surface-2 p-3 text-xs">
      <TriangleAlert className="mt-px size-3.5 shrink-0 text-danger" />
      <div className="min-w-0">
        <p className="m-0 whitespace-pre-wrap break-words">{notice.text}</p>
        {action ? (
          <button
            type="button"
            className="mt-1.5 font-medium text-accent underline underline-offset-2"
            onClick={() => {
              useShell.getState().closeShare();
              command({ cmd: 'share_notice', action: action.id });
            }}
          >
            {action.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** The title row's Copy link: the link of the first place it is shared in, or its address on this computer. */
function HeaderLink() {
  const view = useShell((state) => state.sharing.view);
  const link = view ? panelLink([...view.sites, ...view.lingering], shellLink()) : null;
  const copied = useShell((state) => !!link && state.share.copied === link.which);
  // Until the shares are read there is no saying whose link it is.
  if (!link) return null;
  const copy = (): void => {
    if (link.site === null) void copyShareLink(link.which, link.url);
    else if (link.site === LOCAL_SITE) void copyNetworkLink(link.which, link.url, false);
    else void copySiteLink(link.which, link.url);
  };
  return (
    <Button
      size="lg"
      variant="ghost"
      data-share-link={link.site ?? ''}
      title={t(link.line)}
      tone={copied ? 'success' : undefined}
      className="shrink-0 gap-1.5 px-2 font-normal"
      icon={copied ? <Check className="size-4" /> : link.site === null ? <Lock className="size-4" /> : <Link className="size-4" />}
      onClick={copy}
    >
      {copied ? t('copied') : t(link.site === null ? 'copyPrivateLink' : 'copyLink')}
    </Button>
  );
}

/** Loads a v1 page's export items into the panel. */
async function loadExports(): Promise<void> {
  const items = await requestExports();
  if (useShell.getState().shareOpen) useShell.getState().patchShare({ exports: items });
}

// ---- the button and the popover ------------------------------------------------------------------------------------

/** The places the artifact is shared in, for the Share button's mark: the panel's view, else the library's, else the older marks. */
function useSharePlaces(): SharePlace[] {
  const local = useShell((state) => !!state.boot && !state.boot.cloud && !state.boot.typeServer);
  const view = useShell((state) => state.sharing.view);
  const summaries = useShell((state) => state.artifact?.shares ?? null);
  const network = useShell((state) => isShared(state.share.view, state.report, state.artifact));
  const webShareUrl = useShell((state) => state.artifact?.webShare?.url ?? null);
  const remoteUrl = useShell((state) => state.artifact?.remote?.url ?? null);
  if (!local) return [];
  return sharePlaces({ view, summaries, network, webShareUrl, remoteUrl });
}

/** The Share panel's popover and its button: the share icon, "Share", and how many places it is shared in. */
export function SharePanel() {
  const boot = useBoot();
  const title = useTitle();
  const open = useShell((state) => state.shareOpen);
  const asked = useShell((state) => state.sharePage);
  const details = useShell((state) => state.shareDetails);
  const rights = useDetailsRights();
  const [detailsSaved, setDetailsSaved] = useState(false);
  const [detailsLeft, setDetailsLeft] = useState(false);
  const [settings, setSettings] = useState(false);
  const settingsRef = useRef(false);
  settingsRef.current = settings;
  const error = useShell((state) => state.share.error);
  const unsupported = useShell((state) => state.share.unsupported);
  const view = useShell((state) => state.share.view);
  const artifact = useShell((state) => state.artifact);
  const report = useShell((state) => state.report);
  const missing = useShell((state) => state.sharing.missing);
  // A site card's settings page, opened by the gear in its row.
  const settingsCard = useShell((state) => (state.sharing.settings ? (state.sharing.view?.sites.find((card) => card.site.id === state.sharing.settings) ?? null) : null));
  const sharesEnabled = useShell((state) => state.sharing.view?.enabled ?? false);
  const store = useShell.getState();
  const places = useSharePlaces();
  // A site's own Shell and a type server's own: one dot while it is shared, as before.
  const local = !boot.cloud && !boot.typeServer;
  const shared = local ? places.length > 0 : isShared(view, report, artifact);
  const [asking, setAsking] = useState<AskSpec | null>(null);
  const menus = useRef(new Set<string>());
  const menuEscapedAt = useRef(0);
  const askingRef = useRef<AskSpec | null>(null);
  askingRef.current = asking;

  const layers = useRef<Layers>({
    menu(id, isOpen, reason) {
      if (isOpen) menus.current.add(id);
      else menus.current.delete(id);
      if (!isOpen && reason === 'escape-key') menuEscapedAt.current = performance.now();
    },
    ask: (spec) => setAsking(spec),
  }).current;

  const standalone = useShell(state => state.boot?.typeServer);
  useEffect(() => {
    if (!open) {
      setAsking(null);
      setDetailsSaved(false);
      setDetailsLeft(false);
      setSettings(false);
    }
  }, [open]);

  // This computer's own Shell: the artifact's shares on every site, read while open and polled every 4 s (uploads,
  // sync, guests who come and go). A daemon from before sites answers 404: the older pollers below take over.
  useEffect(() => {
    if (!open || !sharesOffered()) return;
    // Each site read afresh once (its own name, what it offers this account), then the shares; the polling does not.
    void refreshSitesOnce();
    const timer = setInterval(() => void refreshShares(), 4000);
    return () => {
      clearInterval(timer);
      sharingPanelClosed();
    };
  }, [open, missing]);

  // A site's own Shell, a type server's own and a daemon from before sites: this network's (or the site's) sharing,
  // loaded then polled every 4 s, unless the type cannot share.
  useEffect(() => {
    if (!open || (local && !missing)) return;
    if (standalone && !standalone.sharePath) return;
    void refreshShare();
    if (unsupported) return;
    const timer = setInterval(() => void refreshShare(), 4000);
    return () => clearInterval(timer);
  }, [open, standalone, unsupported, local, missing]);

  // A daemon from before sites: publishing and "Anyone with the link", as it read them.
  useEffect(() => {
    if (!open || !local || !missing) return;
    void refreshRemotes();
    void refreshWebShare().then(() => checkWebShare());
    const timer = setInterval(() => {
      void refreshRemotes();
      void refreshWebShare();
    }, 4000);
    return () => {
      clearInterval(timer);
      publishPanelClosed();
      webSharePanelClosed();
    };
  }, [open, local, missing]);

  // A v1 page's downloads, once it reports it has some (a page with `formats` lists them in its report).
  const allowed = useShell(exportAllowed);
  const v1Exports = allowed && !!report.exports && !report.formats?.length;
  useEffect(() => {
    if (open && v1Exports) void loadExports();
  }, [open, v1Exports]);
  const exports = standalone ? standalone.role === 'owner' && Boolean(report.formats?.length) : allowed && hasExportPage(report);
  // An older version's page: the agent would work from the artifact as it is now.
  const turns = useMayAsk() && TURN_INTO_SHOWN && local && offersArchive(report);
  const page: SharePage = (isExportPage(asked) && !exports) || (asked === 'turn' && !turns) ? 'share' : asked;
  const cloudSettings = hasCloudSettings(view?.cloud);

  // Where it can be sent to, read each time the Export page shows (the doc has another tab open, or was sent since).
  const sends = maySend(boot, report);
  const exporting = open && isExportPage(page) && sends;
  useEffect(() => {
    if (exporting) void loadSend();
  }, [exporting, boot.id]);
  const sendTarget = useShell((state) => targetOf(state.send, state.send.page));

  // Another page: it starts at its top, with the keyboard on Back, or on the row of the page the person came back from.
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<SharePage | null>(null);
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = open ? page : null;
    const popup = box.current?.parentElement;
    if (!open || !from || from === page || !box.current || !popup) return;
    box.current.scrollTop = 0;
    const row = popup.querySelector<HTMLElement>(`[data-share-step="${from}"]`) ?? popup.querySelector<HTMLElement>('[data-share-back]');
    row?.focus({ preventScroll: true });
  }, [open, page]);

  /** Back from Edit details to the first page (opened from the title menu, it closes the panel). */
  const leaveDetails = (saved: boolean): void => {
    if (useShell.getState().shareDetails === 'thumbnail') return store.closeShare();
    store.closeDetails();
    setDetailsSaved(saved);
    setDetailsLeft(true);
  };

  const onOpenChange = (next: boolean, details: BasePopover.Root.ChangeEventDetails): void => {
    // Where the person left off: a send that runs, or a form they filled in.
    if (next) return store.openShare(sends && sendTarget ? 'export' : 'share');
    switch (details.reason) {
      case 'escape-key':
        // The top layer first: the confirm box, then a share's confirmation, then a menu (which closes itself), then the panel.
        if (askingRef.current) return setAsking(null);
        if (useShell.getState().sharing.confirm) return closeShareConfirm();
        if (useShell.getState().webShare.confirm.step === 'open') return closeWebShareConfirm();
        if (menus.current.size || performance.now() - menuEscapedAt.current < 250) return;
        if (useShell.getState().shareDetails === 'all') return leaveDetails(false);
        if (settingsRef.current) return setSettings(false);
        if (useShell.getState().sharing.settings) return closeCardSettings();
        if (exporting && page === 'export' && sendTarget) return leaveSendPage();
        break;
      case 'outside-press': {
        const target = details.event.target;
        if (target instanceof Element && target.closest('[data-share-menu]')) return;
        break;
      }
      case 'focus-out':
        // Focus moves into the panel's menus (outside the popup); a press elsewhere closes it.
        return;
      default:
        break;
    }
    store.closeShare();
  };

  // The first page itself, with nothing in its place.
  const first = page === 'share' && !(details && rights) && !(settingsCard && cardSettingsOffered(settingsCard)) && !(settings && cloudSettings);

  const placeName = (place: SharePlace): string => place.name || t('siteLocal');
  const tooltip = local
    ? [t('share'), places.length ? `${t(places.length === 1 ? 'sharedPlaceOne' : 'sharedPlaces', { count: places.length })}: ${places.map(placeName).join(', ')}` : ''].filter(Boolean).join(' · ')
    : [t('share'), shared ? t(boot.cloud ? 'sharedWithOthers' : 'sharedOnNetwork') : ''].filter(Boolean).join(' · ');

  return (
    <BasePopover.Root open={open} onOpenChange={onOpenChange}>
      <BasePopover.Trigger
        render={
          <Button
            size="lg"
            variant="ghost"
            title={tooltip}
            aria-label={t('share')}
            className="gap-1.5 px-2 font-normal data-[popup-open]:bg-hover"
            icon={<Share2 className="size-4" />}
          >
            <span className={boot.type === 'docs' ? undefined : 'max-sm:hidden'}>{t('share')}</span>
            {shared && local ? (
              <span
                data-share-dot=""
                data-share-count={places.length}
                aria-label={t(places.length === 1 ? 'sharedPlaceOne' : 'sharedPlaces', { count: places.length })}
                className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-success px-1 text-[10px] font-semibold leading-none text-white max-sm:absolute max-sm:right-0.5 max-sm:top-0.5"
              >
                {places.length}
              </span>
            ) : shared ? (
              <span aria-hidden data-share-dot="" className="size-1.5 shrink-0 rounded-full bg-success max-sm:absolute max-sm:right-1 max-sm:top-1" />
            ) : null}
          </Button>
        }
      />
      <BasePopover.Portal>
        {/* Always under its button: a page taller than the room below scrolls inside the panel, rather than the panel
            moving beside the button over the artifact and back under it when a shorter page opens. */}
        <BasePopover.Positioner side="bottom" align="end" sideOffset={10} collisionPadding={12} collisionAvoidance={{ fallbackAxisSide: 'none' }} className="z-[1000]">
          <BasePopover.Popup
            data-share-pop=""
            aria-label={t('shareTitle')}
            className="relative flex max-h-[min(var(--available-height),calc(100vh-24px))] w-[min(460px,calc(100vw-24px))] origin-[var(--transform-origin)] flex-col rounded-2xl bg-surface text-[13px] text-fg shadow-popup outline-none transition-[opacity,transform] duration-100 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0"
          >
            <BasePopover.Arrow className="size-3.5 rotate-45 rounded-tl-[3px] border-l border-t border-line bg-surface data-[side=bottom]:-top-[7px]" />
            <LayersContext.Provider value={layers}>
              <div ref={box} className="min-h-0 overflow-auto overscroll-contain px-5 pb-4 pt-[18px]">
                {details && rights ? (
                  <DetailsEditor only={details} rights={rights} onClose={() => store.closeShare()} onDone={leaveDetails} />
                ) : page === 'share' && settingsCard && cardSettingsOffered(settingsCard) ? (
                  <>
                    <PanelHeader title={t('cardSettings', { site: siteName(settingsCard.site) })} onBack={() => closeCardSettings()} back={{ 'data-share-settings-back': '' }} />
                    <CardSettings card={settingsCard} enabled={sharesEnabled} />
                  </>
                ) : exporting && page === 'export' && sendTarget ? (
                  <SendPage target={sendTarget} onClose={() => store.closeShare()} />
                ) : settings && cloudSettings && view?.cloud ? (
                  <>
                    <PanelHeader title={t('shareSettings')} onBack={() => setSettings(false)} back={{ 'data-share-settings-back': '' }} />
                    <CloudSettings cloud={view.cloud} />
                    {error ? (
                      <div role="alert" className="mt-3 text-xs text-danger">
                        {error}
                      </div>
                    ) : null}
                  </>
                ) : page === 'export' ? (
                  <>
                    <PanelHeader title={t('export')} onBack={() => store.setSharePage('share')} />
                    <ShareNotice />
                    <ExportPage />
                  </>
                ) : page === 'more' ? (
                  <>
                    <PanelHeader title={moreTitle(sends)} onBack={() => store.setSharePage('export')} />
                    <MorePage />
                  </>
                ) : page === 'turn' ? (
                  <>
                    <PanelHeader title={t('turnInto')} onBack={() => store.setSharePage('share')} />
                    <TurnPage />
                  </>
                ) : (
                  <>
                    <PanelHeader title={title || t('shareTitle')}>
                      {local ? <HeaderLink /> : null}
                      {rights ? <DetailsButton saved={detailsSaved} focusEdit={detailsLeft} /> : null}
                      {cloudSettings ? (
                        <IconButton label={t('shareSettings')} icon={<Settings className="size-[18px]" />} size="lg" data-share-settings-open="" onClick={() => setSettings(true)} />
                      ) : null}
                    </PanelHeader>
                    <ShareNotice />
                    <SharingPage />
                    {error ? (
                      <div role="alert" className="mt-3 text-xs text-danger">
                        {error}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
              {first && (exports || turns) ? (
                <div data-share-foot="" className="shrink-0 rounded-b-2xl border-t border-line bg-surface-2 px-3 py-2">
                  {exports ? <StepRow step="export" icon={<Download className="size-[18px]" />} label={t('export')} onOpen={() => store.setSharePage('export')} /> : null}
                  {turns ? <StepRow step="turn" icon={<Files className="size-[18px]" />} label={t('turnInto')} onOpen={() => store.setSharePage('turn')} /> : null}
                </div>
              ) : null}
              {asking ? (
                <AskBox
                  spec={asking}
                  onDone={(yes) => {
                    setAsking(null);
                    if (yes === 'alt') asking.alt?.run();
                    else if (yes) asking.run();
                  }}
                />
              ) : null}
            </LayersContext.Provider>
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
