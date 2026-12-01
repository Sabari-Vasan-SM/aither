import { X } from 'lucide-react';
import { useState } from 'react';
import { DirectPairModal } from './components/DirectPairModal';
import { IncomingOfferModal } from './components/IncomingOfferModal';
import { type AppTab, NavigationShell } from './components/NavigationShell';
import { ReceiveView } from './components/ReceiveView';
import { SendView } from './components/SendView';
import { SettingsView } from './components/SettingsView';
import { TransfersView } from './components/TransfersView';
import { useAitherStore } from './state/useAitherStore';

export function App() {
  const store = useAitherStore();
  const [activeTab, setActiveTab] = useState<AppTab>('send');
  const [showDirectPair, setShowDirectPair] = useState(false);
  const [offerModalDismissed, setOfferModalDismissed] = useState(false);

  const outgoingTransfers = store.activeTransfers.filter((t) => t.direction === 'send');
  const incomingTransfers = store.activeTransfers.filter((t) => t.direction === 'receive');
  const liveTransferCount = store.activeTransfers.filter(
    (t) =>
      t.status === 'connecting' ||
      t.status === 'awaiting_approval' ||
      t.status === 'transferring' ||
      t.status === 'paused',
  ).length;

  const currentOffer = store.incomingOffers[0] ?? null;

  return (
    <NavigationShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      localPeer={store.localPeer}
      networkStatus={store.networkStatus}
      appliedTheme={store.appliedTheme}
      themePref={store.settings.theme}
      onToggleTheme={() =>
        void store.updateSettings({
          theme: store.appliedTheme === 'dark' ? 'light' : 'dark',
        })
      }
      pendingOfferCount={store.incomingOffers.length}
      activeTransferCount={liveTransferCount}
    >
      {activeTab === 'send' && (
        <SendView
          localPeer={store.localPeer}
          peers={store.peers}
          selectedPeerId={store.selectedPeerId}
          onSelectPeer={store.setSelectedPeerId}
          networkStatus={store.networkStatus}
          roomCode={store.settings.roomCode}
          directConnected={store.directConnected}
          onClearDirectPair={store.clearDirectConnected}
          onOpenDirectPair={() => setShowDirectPair(true)}
          onRefreshPeers={() => void store.refreshPeers()}
          stagedFiles={store.stagedFiles}
          onAddFiles={store.addFiles}
          onRemoveFile={store.removeStagedFile}
          onClearFiles={store.clearStagedFiles}
          onStartSend={() => void store.startSend()}
          outgoingTransfers={outgoingTransfers}
          onPause={store.pauseTransfer}
          onResume={store.resumeTransfer}
          onCancel={store.cancelTransfer}
          onRetry={(tx) => void store.retryTransfer(tx)}
          onDismiss={store.dismissTransfer}
        />
      )}

      {activeTab === 'receive' && (
        <ReceiveView
          localPeer={store.localPeer}
          acceptingTransfers={store.settings.acceptingTransfers}
          onToggleAccepting={(val) => void store.updateSettings({ acceptingTransfers: val })}
          requirePin={store.settings.requirePin}
          isSafari={store.env.isSafari}
          safariLanUnlocked={store.safariLanUnlocked}
          onUnlockSafari={() => void store.handleUnlockSafari()}
          onOpenDirectPair={() => setShowDirectPair(true)}
          incomingOffers={store.incomingOffers}
          onOpenOfferModal={() => setOfferModalDismissed(false)}
          incomingTransfers={incomingTransfers}
          onDownloadFile={store.downloadReceivedFile}
          onDownloadZip={store.downloadBatchAsZip}
          onCancelTransfer={store.cancelTransfer}
          onDismissTransfer={store.dismissTransfer}
        />
      )}

      {activeTab === 'transfers' && (
        <TransfersView
          activeTransfers={store.activeTransfers}
          history={store.history}
          onPause={store.pauseTransfer}
          onResume={store.resumeTransfer}
          onCancel={store.cancelTransfer}
          onRetry={(tx) => void store.retryTransfer(tx)}
          onDismiss={store.dismissTransfer}
          onDownloadFile={store.downloadReceivedFile}
          onClearHistory={() => void store.clearTransferHistory()}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsView
          settings={store.settings}
          onUpdateSettings={store.updateSettings}
          networkStatus={store.networkStatus}
          capabilities={store.env.capabilities}
          os={store.env.os}
          browser={store.env.browser}
          isSecureContext={store.env.isSecureContext}
          isSafari={store.env.isSafari}
          safariLanUnlocked={store.safariLanUnlocked}
          onUnlockSafari={() => void store.handleUnlockSafari()}
          onOpenDirectPair={() => setShowDirectPair(true)}
        />
      )}

      {currentOffer && !offerModalDismissed && (
        <IncomingOfferModal
          offer={currentOffer.offer}
          requirePin={store.settings.requirePin}
          canFsAccess={store.env.capabilities.fsAccess}
          onAccept={async (opts) => {
            await store.acceptIncomingOffer(currentOffer.offer.transferId, opts);
            setOfferModalDismissed(false);
            setActiveTab('receive');
          }}
          onReject={(reason) => {
            store.rejectIncomingOffer(currentOffer.offer.transferId, reason);
            setOfferModalDismissed(false);
          }}
        />
      )}

      {showDirectPair && (
        <DirectPairModal
          onClose={() => setShowDirectPair(false)}
          onCreateOffer={store.createDirectOffer}
          onAcceptOffer={store.acceptDirectOffer}
          onCompleteOffer={store.completeDirectOffer}
        />
      )}

      {store.toastMessage && (
        <div className="m3-snackbar" role="status" aria-live="polite">
          <span>{store.toastMessage}</span>
          <button
            type="button"
            onClick={() => store.setToastMessage(null)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              display: 'grid',
              placeItems: 'center',
              padding: 2,
            }}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </NavigationShell>
  );
}
export default App;
