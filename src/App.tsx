import { useState } from 'react';
import { DirectPairModal } from './components/DirectPairModal';
import { HistoryView } from './components/HistoryView';
import { HomeView } from './components/HomeView';
import { IncomingOfferModal } from './components/IncomingOfferModal';
import { MsIcon } from './components/MaterialComponents';
import { type AppTab, NavigationShell } from './components/NavigationShell';
import { SendView } from './components/SendView';
import { SettingsView } from './components/SettingsView';
import { SplashScreen } from './components/SplashScreen';
import { TransfersView } from './components/TransfersView';
import { useAitherStore } from './state/useAitherStore';

export function App() {
  const store = useAitherStore();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [showDirectPair, setShowDirectPair] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  const liveTransferCount = store.activeTransfers.filter(
    (t) =>
      t.status === 'connecting' ||
      t.status === 'awaiting_approval' ||
      t.status === 'transferring' ||
      t.status === 'paused',
  ).length;

  const currentOffer = store.incomingOffers[0] ?? null;

  return (
    <>
      {showSplash && (
        <SplashScreen
          ready={store.localPeer.publicKeyFingerprint !== '........'}
          onDismiss={() => setShowSplash(false)}
        />
      )}
      <NavigationShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      localPeer={store.localPeer}
      networkStatus={store.networkStatus}
      appliedTheme={store.appliedTheme}
      onToggleTheme={() =>
        void store.updateSettings({
          theme: store.appliedTheme === 'dark' ? 'light' : 'dark',
        })
      }
      pendingOfferCount={store.incomingOffers.length}
      activeTransferCount={liveTransferCount}
    >
      {activeTab === 'home' && (
        <HomeView
          localPeer={store.localPeer}
          peers={store.peers}
          settings={store.settings}
          networkStatus={store.networkStatus}
          isSafari={store.env.isSafari}
          safariLanUnlocked={store.safariLanUnlocked}
          history={store.history}
          onSelectPeerAndSend={(peerId) => {
            store.setSelectedPeerId(peerId);
            setActiveTab('send');
          }}
          onToggleAccepting={(val) => void store.updateSettings({ acceptingTransfers: val })}
          onTogglePin={(val) => void store.updateSettings({ requirePin: val })}
          onRefreshPeers={() => void store.refreshPeers()}
          onOpenDirectPair={() => setShowDirectPair(true)}
          onUnlockSafari={() => void store.handleUnlockSafari()}
          onGoToHistory={() => setActiveTab('history')}
        />
      )}

      {activeTab === 'send' && (
        <SendView
          localPeer={store.localPeer}
          peers={store.peers}
          selectedPeerId={store.selectedPeerId}
          onSelectPeer={store.setSelectedPeerId}
          networkStatus={store.networkStatus}
          directConnected={store.directConnected}
          onClearDirectPair={store.clearDirectConnected}
          onOpenDirectPair={() => setShowDirectPair(true)}
          onRefreshPeers={() => void store.refreshPeers()}
          stagedFiles={store.stagedFiles}
          onAddFiles={store.addFiles}
          onRemoveFile={store.removeStagedFile}
          onClearFiles={store.clearStagedFiles}
          onStartSend={async () => {
            await store.startSend();
            setActiveTab('transfers');
          }}
          onToast={store.setToastMessage}
        />
      )}

      {activeTab === 'transfers' && (
        <TransfersView
          localPeer={store.localPeer}
          activeTransfers={store.activeTransfers}
          incomingOffers={store.incomingOffers}
          lanIpUnlocked={store.safariLanUnlocked}
          onOpenOfferModal={() => {}}
          onPause={store.pauseTransfer}
          onResume={store.resumeTransfer}
          onCancel={store.cancelTransfer}
          onRetry={(tx) => void store.retryTransfer(tx)}
          onUnlockAndRetry={(tx) => void store.unlockAndRetryTransfer(tx)}
          onOpenDirectPair={() => setShowDirectPair(true)}
          onDismiss={store.dismissTransfer}
          onDownloadFile={(file, transferId) => void store.downloadReceivedFile(file, transferId)}
          onDownloadZip={store.downloadBatchAsZip}
          onGoToSend={() => setActiveTab('send')}
        />
      )}

      {activeTab === 'history' && (
        <HistoryView
          history={store.history}
          onClearHistory={store.clearTransferHistory}
          onGoToSend={() => setActiveTab('send')}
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

      {currentOffer && (
        <IncomingOfferModal
          offer={currentOffer.offer}
          requirePin={store.settings.requirePin}
          canFsAccess={store.env.capabilities.fsAccess}
          onAccept={async (opts) => {
            await store.acceptIncomingOffer(currentOffer.offer.transferId, opts);
            setActiveTab('transfers');
          }}
          onReject={(reason) => {
            store.rejectIncomingOffer(currentOffer.offer.transferId, reason);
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
        <div className="st-toast" role="status" aria-live="polite">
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
            <MsIcon name="close" size={16} />
          </button>
        </div>
      )}
    </NavigationShell>
    </>
  );
}
export default App;
