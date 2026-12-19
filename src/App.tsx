/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AuthScreen } from './components/AuthScreen';
import { ConfirmModal } from './components/ConfirmModal';
import { DashboardView } from './components/DashboardView';
import { DivisionModal } from './components/DivisionModal';
import { DivisionWorkspace } from './components/DivisionWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSettingsModal } from './components/GlobalSettingsModal';
import { PublicPixView } from './components/PublicPixView';
import { QuickSplitView } from './components/QuickSplitView';
import { ToastProvider, useToast } from './components/Toast';
import { formatFriendlyError } from './lib/errorMessages';
import { auth } from './lib/firebase';
import { decodeShareablePixFromUrl, type ShareablePixPayload } from './lib/pix';
import {
  createDivision,
  deleteDivisionCascade,
  duplicateDivision,
  fetchAllDivisionsAndSnapshots,
  getOrCreateUserProfile,
  updateDivisionMetadata,
  updateDivisionStatus,
} from './services/firestoreService';
import type { Division, DivisionSnapshot, UserProfile } from './types';

function DivisionXApp() {
  const { showToast } = useToast();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [snapshots, setSnapshots] = useState<DivisionSnapshot[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [activeDivisionId, setActiveDivisionId] = useState<string | null>(null);
  const [quickSplitOpen, setQuickSplitOpen] = useState(false);
  const [sharedPixPayload, setSharedPixPayload] = useState<ShareablePixPayload | null>(() =>
    decodeShareablePixFromUrl()
  );

  // Modals
  const [divisionModal, setDivisionModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit' | 'duplicate';
    division?: Division;
    snapshot?: DivisionSnapshot;
  }>({ open: false, mode: 'create' });

  const [globalSettingsOpen, setGlobalSettingsOpen] = useState(false);
  const [deleteTargetDivision, setDeleteTargetDivision] = useState<Division | null>(null);
  const [deletingDivision, setDeletingDivision] = useState(false);

  const loadDashboard = useCallback(async (uid: string) => {
    setLoadingSnapshots(true);
    try {
      const list = await fetchAllDivisionsAndSnapshots(uid);
      setSnapshots(list);
    } catch (err) {
      showToast(formatFriendlyError(err, 'carregar suas divisões'), 'error');
    } finally {
      setLoadingSnapshots(false);
    }
  }, [showToast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (currentUser) {
        try {
          const profile = await getOrCreateUserProfile(
            currentUser.uid,
            currentUser.displayName || 'Organizador',
            currentUser.email || ''
          );
          setUserProfile(profile);
        } catch {
          // Non-fatal fallback profile
        }
        void loadDashboard(currentUser.uid);
      } else {
        setUserProfile(null);
        setSnapshots([]);
        setActiveDivisionId(null);
      }
    });
    return unsub;
  }, [loadDashboard]);

  const handleBackToDashboard = () => {
    setActiveDivisionId(null);
    if (user) {
      void loadDashboard(user.uid);
    }
  };

  const handleCreateDivision = async (payload: Parameters<typeof createDivision>[1]) => {
    if (!user) return;
    const created = await createDivision(user.uid, payload);
    showToast('Divisão criada com sucesso.');
    await loadDashboard(user.uid);
    setActiveDivisionId(created.id);
  };

  const handleEditDivision = async (
    divisionId: string,
    payload: Parameters<typeof updateDivisionMetadata>[1]
  ) => {
    if (!user) return;
    await updateDivisionMetadata(divisionId, payload);
    showToast('Divisão atualizada.');
    await loadDashboard(user.uid);
  };

  const handleDuplicateDivision = async (
    source: DivisionSnapshot,
    options: Parameters<typeof duplicateDivision>[2]
  ) => {
    if (!user) return;
    const duplicated = await duplicateDivision(user.uid, source, options);
    showToast('Divisão duplicada com sucesso.');
    await loadDashboard(user.uid);
    setActiveDivisionId(duplicated.id);
  };

  const handleToggleArchive = async (division: Division) => {
    if (!user) return;
    try {
      const nextStatus = division.status === 'archived' ? 'active' : 'archived';
      await updateDivisionStatus(division.id, nextStatus);
      showToast(nextStatus === 'archived' ? 'Divisão arquivada.' : 'Divisão restaurada.');
      await loadDashboard(user.uid);
    } catch (err) {
      showToast(formatFriendlyError(err, 'alterar o status da divisão'), 'error');
    }
  };

  const handleConfirmDeleteDivision = async () => {
    if (!user || !deleteTargetDivision) return;
    setDeletingDivision(true);
    try {
      await deleteDivisionCascade(user.uid, deleteTargetDivision.id);
      showToast('Divisão excluída permanentemente.');
      if (activeDivisionId === deleteTargetDivision.id) {
        setActiveDivisionId(null);
      }
      setDeleteTargetDivision(null);
      await loadDashboard(user.uid);
    } catch (err) {
      showToast(formatFriendlyError(err, 'excluir a divisão'), 'error');
    } finally {
      setDeletingDivision(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleExitSharedPix = () => {
    setSharedPixPayload(null);
    if (typeof window !== 'undefined') {
      const cleanUrl = `${window.location.origin}${window.location.pathname}`;
      window.history.replaceState({}, document.title, cleanUrl);
    }
  };

  if (sharedPixPayload) {
    return <PublicPixView payload={sharedPixPayload} onExit={handleExitSharedPix} />;
  }

  if (quickSplitOpen) {
    return (
      <QuickSplitView
        userProfile={userProfile}
        isAuthenticated={Boolean(user)}
        onBack={() => setQuickSplitOpen(false)}
        onRequestSignIn={() => setQuickSplitOpen(false)}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#050505] text-zinc-100 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-zinc-800 border-t-white animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onOpenQuickSplit={() => setQuickSplitOpen(true)} />;
  }

  return (
    <>
      {activeDivisionId ? (
        <DivisionWorkspace
          ownerId={user.uid}
          divisionId={activeDivisionId}
          onBackToDashboard={handleBackToDashboard}
          onRequestDuplicate={(snap) =>
            setDivisionModal({ open: true, mode: 'duplicate', snapshot: snap })
          }
          onRequestDelete={(div) => setDeleteTargetDivision(div)}
        />
      ) : (
        <DashboardView
          snapshots={snapshots}
          loading={loadingSnapshots}
          userEmail={user.email || ''}
          userName={userProfile?.displayName || user.displayName || 'Organizador'}
          onCreateDivision={() => setDivisionModal({ open: true, mode: 'create' })}
          onOpenQuickSplit={() => setQuickSplitOpen(true)}
          onOpenDivision={(id) => setActiveDivisionId(id)}
          onEditDivision={(div) =>
            setDivisionModal({ open: true, mode: 'edit', division: div })
          }
          onDuplicateDivision={(snap) =>
            setDivisionModal({ open: true, mode: 'duplicate', snapshot: snap })
          }
          onToggleArchiveDivision={handleToggleArchive}
          onDeleteDivision={(div) => setDeleteTargetDivision(div)}
          onOpenGlobalSettings={() => setGlobalSettingsOpen(true)}
          onSignOut={handleSignOut}
        />
      )}

      <DivisionModal
        open={divisionModal.open}
        mode={divisionModal.mode}
        initialDivision={divisionModal.division}
        sourceSnapshot={divisionModal.snapshot}
        userProfile={userProfile}
        onClose={() => setDivisionModal((prev) => ({ ...prev, open: false }))}
        onSubmitCreate={handleCreateDivision}
        onSubmitEdit={handleEditDivision}
        onSubmitDuplicate={handleDuplicateDivision}
      />

      <GlobalSettingsModal
        open={globalSettingsOpen}
        userProfile={userProfile}
        uid={user.uid}
        onClose={() => setGlobalSettingsOpen(false)}
        onProfileUpdated={setUserProfile}
        onDataRestored={() => void loadDashboard(user.uid)}
      />

      <ConfirmModal
        open={Boolean(deleteTargetDivision)}
        title="Excluir divisão"
        description={`Tem certeza que deseja excluir permanentemente a divisão "${deleteTargetDivision?.name}"?`}
        consequences={[
          'Todos os participantes, categorias e despesas desta divisão serão removidos.',
          'Todo o histórico de pagamentos vinculado será apagado.',
          'Esta ação não afeta outras divisões.',
        ]}
        confirmLabel="Excluir definitivamente"
        destructive
        loading={deletingDivision}
        onCancel={() => setDeleteTargetDivision(null)}
        onConfirm={handleConfirmDeleteDivision}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <DivisionXApp />
      </ToastProvider>
    </ErrorBoundary>
  );
}
