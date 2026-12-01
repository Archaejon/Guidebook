import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { Route, Routes, Link } from 'react-router-dom';
import { Layout } from './components/Layout';

/**
 * Pages load on demand, each in its own chunk. A reader opening /read gets the
 * edition pages without the studio's editors, and a writer gets each editor the
 * first time they open it. `page()` adapts a named export to `React.lazy`.
 */
function page<M>(load: () => Promise<M>, name: keyof M) {
  return lazy(async () => ({ default: (await load())[name] as unknown as ComponentType }));
}

const HomePage = page(() => import('./pages/Home'), 'HomePage');
const GuidePage = page(() => import('./pages/Guide'), 'GuidePage');
const DomainPage = page(() => import('./pages/Guide'), 'DomainPage');
const SectionPage = page(() => import('./pages/Guide'), 'SectionPage');
const AllMethodsPage = page(() => import('./pages/Guide'), 'AllMethodsPage');
const MethodPage = page(() => import('./pages/MethodPage'), 'MethodPage');
const MethodEditorPage = page(() => import('./pages/MethodEditor'), 'MethodEditorPage');
const StudioOverviewPage = page(() => import('./pages/Studio'), 'StudioOverviewPage');
const StudioDocumentPage = page(() => import('./pages/Studio'), 'StudioDocumentPage');
const ResearchPage = page(() => import('./pages/Research'), 'ResearchPage');
const SourceDetailPage = page(() => import('./pages/SourceDetail'), 'SourceDetailPage');
const ResearchEditorPage = page(() => import('./pages/ResearchEditor'), 'ResearchEditorPage');
const NoteEditorPage = page(() => import('./pages/NoteEditor'), 'NoteEditorPage');
const ConnectionsPage = page(() => import('./pages/Connections'), 'ConnectionsPage');
const ExperimentsPage = page(() => import('./pages/Experiments'), 'ExperimentsPage');
const ExperimentDetailPage = page(() => import('./pages/Experiments'), 'ExperimentDetailPage');
const ScalesPage = page(() => import('./pages/Scales'), 'ScalesPage');
const SearchPage = page(() => import('./pages/SearchPage'), 'SearchPage');
const InboxPage = page(() => import('./pages/Inbox'), 'InboxPage');
const SettingsPage = page(() => import('./pages/Settings'), 'SettingsPage');
const ReaderPage = page(() => import('./pages/Reader'), 'ReaderPage');
const JoinPage = page(() => import('./pages/Join'), 'JoinPage');
const EditionLandingPage = page(() => import('./pages/Edition'), 'EditionLandingPage');
const EditionDomainPage = page(() => import('./pages/Edition'), 'EditionDomainPage');
const EditionSectionPage = page(() => import('./pages/Edition'), 'EditionSectionPage');
const EditionMethodPage = page(() => import('./pages/Edition'), 'EditionMethodPage');
const EditionChapterPage = page(() => import('./pages/Edition'), 'EditionChapterPage');

import { EmptyState } from './components/ui';
import { RouteTitle } from './components/RouteTitle';
import { useStore } from './store';

/**
 * Editors read their initial draft from the project on mount, so nothing is
 * rendered until the stored project has been loaded. Without this gate a deep
 * link opened on a cold start would briefly (or permanently) see seed data and
 * report the record as missing.
 */
function Loading({ label }: { label: string }) {
  return (
    <div className="workspace-loading" role="status" aria-live="polite">
      <div className="workspace-loading-mark">
        <span />
        <span />
        <span />
      </div>
      <p>{label}</p>
    </div>
  );
}

function WorkspaceGate({ children }: { children: ReactNode }) {
  const { ready } = useStore();
  if (!ready) return <Loading label="Opening your library…" />;
  return <>{children}</>;
}

function NotFoundPage() {
  return (
    <div className="page">
      <EmptyState
        icon="alert"
        title="Page not found"
        body="That route does not exist in this workspace."
        action={<Link to="/" className="button primary">Return home</Link>}
      />
    </div>
  );
}

export default function App() {
  return (
    <WorkspaceGate>
      <RouteTitle />
      <Suspense fallback={<Loading label="Opening…" />}>
      <Routes>
      {/**
       * The public edition renders the committed content file, not this
       * browser's workspace, so a visitor sees the same guide and the same
       * URLs. `method` is a static segment and outranks `:domainSlug` in the
       * router's ranking. The workspace reader moved to /preview.
       */}
      <Route path="/read" element={<EditionLandingPage />} />
      <Route path="/read/chapter/:chapterSlug" element={<EditionChapterPage />} />
      <Route path="/read/method/:methodSlug" element={<EditionMethodPage />} />
      <Route path="/read/:domainSlug" element={<EditionDomainPage />} />
      <Route path="/read/:domainSlug/:sectionSlug" element={<EditionSectionPage />} />
      <Route path="/preview" element={<ReaderPage />} />
      <Route path="/join" element={<JoinPage />} />
      <Route
        path="*"
        element={
          <Layout>
            <Suspense fallback={<Loading label="Opening…" />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/guide" element={<GuidePage />} />
              <Route path="/guide/methods" element={<AllMethodsPage />} />
              <Route path="/guide/section/:sectionId" element={<SectionPage />} />
              <Route path="/guide/:domainId" element={<DomainPage />} />
              <Route path="/method/:methodId/edit" element={<MethodEditorPage />} />
              <Route path="/method/:methodId" element={<MethodPage />} />
              <Route path="/studio" element={<StudioOverviewPage />} />
              <Route path="/studio/:docId" element={<StudioDocumentPage />} />
              <Route path="/research" element={<ResearchPage />} />
              <Route path="/research/note/:noteId" element={<NoteEditorPage />} />
              <Route path="/research/:sourceId/edit" element={<ResearchEditorPage />} />
              <Route path="/research/:sourceId" element={<SourceDetailPage />} />
              <Route path="/connections" element={<ConnectionsPage />} />
              <Route path="/experiments" element={<ExperimentsPage />} />
              <Route path="/experiments/:experimentId" element={<ExperimentDetailPage />} />
              <Route path="/scales" element={<ScalesPage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/inbox" element={<InboxPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
            </Suspense>
          </Layout>
        }
      />
      </Routes>
      </Suspense>
    </WorkspaceGate>
  );
}
