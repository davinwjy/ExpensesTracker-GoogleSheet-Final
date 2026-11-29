import React, { useState, useEffect } from 'react';
import {
  X,
  Flame,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  ShieldCheck,
  CloudUpload,
  Smartphone,
  QrCode,
} from 'lucide-react';
import {
  getStoredFirebaseConfig,
  parseFirebaseConfigInput,
  saveFirebaseConfig,
  removeFirebaseConfig,
  isFirebaseActive,
  generateFirebaseShareUrl,
  FirebaseConfig,
} from '../../lib/firebase';
import { firestoreService } from '../../lib/firestoreService';
import { useAuth } from '../../context/AuthContext';
import { useFinance } from '../../context/FinanceContext';

interface FirebaseSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FirebaseSetupModal: React.FC<FirebaseSetupModalProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { refreshData } = useFinance();

  const [inputConfig, setInputConfig] = useState('');
  const [currentConfig, setCurrentConfig] = useState<FirebaseConfig | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [migratedCount, setMigratedCount] = useState<number | null>(null);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [showQrCode, setShowQrCode] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCurrentConfig(getStoredFirebaseConfig());
      setError('');
      setSuccess('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!inputConfig.trim()) {
      setError('Please paste your Firebase configuration object or JSON');
      return;
    }

    setIsSaving(true);
    try {
      const parsed = parseFirebaseConfigInput(inputConfig);
      saveFirebaseConfig(parsed);
      setCurrentConfig(parsed);
      setSuccess('Firebase configuration saved successfully! Cloud sync is now active.');
      setInputConfig('');
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } catch (err: any) {
      setError(err?.message || 'Failed to parse Firebase configuration');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisconnect = () => {
    if (window.confirm('Are you sure you want to disconnect Firebase cloud sync? The app will revert to local offline storage.')) {
      removeFirebaseConfig();
    }
  };

  const handleMigrateData = async () => {
    if (!user) return;
    setIsMigrating(true);
    setError('');
    try {
      const count = await firestoreService.uploadLocalDataToFirestore(user.id);
      setMigratedCount(count);
      setSuccess(`Successfully uploaded ${count} local items to your Firebase cloud database!`);
      await refreshData();
    } catch (err: any) {
      setError(err?.message || 'Failed to upload local data to cloud');
    } finally {
      setIsMigrating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden">
      {/* Backdrop */}
      <div onClick={onClose} className="fixed inset-0 bg-black/80 transition-opacity" />

      {/* Modal Dialog Card */}
      <div className="relative w-full max-w-xl bg-sheet border-t sm:border border-rule rounded-t sm:rounded-control flex flex-col max-h-[92vh] sm:max-h-[88vh] z-10 overflow-hidden animate-in slide-in-from-bottom-5 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95 text-ink">
        {/* Mobile Drag Indicator */}
        <div className="sm:hidden flex justify-center pt-2 pb-1 shrink-0 bg-ink/[0.04]">
          <div className="w-8 h-1 rounded-full bg-ink/10" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-rule bg-ink/[0.04] shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-control bg-warn/10 border border-rule text-warn flex items-center justify-center shrink-0">
              <Flame className="w-3.5 h-3.5 fill-warn text-warn" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  CLOUD REPLICATION (FIREBASE)
                </h3>
                {currentConfig && (
                  <span className="px-1.5 py-0.2 rounded-control text-xs font-semibold bg-income/20 text-income border border-rule">
                    Online
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-soft">
                Bidirectional real-time replication between mobile & desktop
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-ink-soft hover:text-ink rounded-control hover:bg-ink/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 overscroll-contain">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-panel bg-expense/10 border border-rule text-expense text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 p-3 rounded-panel bg-income/10 border border-rule text-income text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-income" />
              <span>{success}</span>
            </div>
          )}

          {/* Current Status Card */}
          {currentConfig ? (
            <div className="p-4 rounded-panel bg-income/10 border border-rule space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-income font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Cloud Sync Active!</span>
                </div>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="flex items-center gap-1 text-xs text-expense hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Disconnect</span>
                </button>
              </div>
              <p className="text-xs text-ink">
                Connected to project: <strong className="text-ink ">{currentConfig.projectId}</strong>. Any transactions entered on mobile will instantly sync across all devices in real-time!
              </p>

              {user && (
                <div className="pt-2 border-t border-rule">
                  <button
                    type="button"
                    onClick={handleMigrateData}
                    disabled={isMigrating}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-control bg-income text-on-accent font-semibold text-xs hover:opacity-90 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload className="w-4 h-4" />
                    <span>{isMigrating ? 'Uploading...' : 'Upload Local Offline Data to Cloud'}</span>
                  </button>
                  {migratedCount !== null && (
                    <p className="text-xs text-income mt-1">
                      &check; {migratedCount} items successfully synchronized to cloud database.
                    </p>
                  )}
                </div>
              )}

              {/* Seamless Mobile Connect Card */}
              <div className="pt-3 border-t border-rule space-y-2">
                <div className="flex items-center gap-2 text-ink font-semibold text-xs">
                  <Smartphone className="w-4 h-4 text-income" />
                  <span>Connect Mobile Device to Database (Instant Link)</span>
                </div>
                <p className="text-xs text-ink-soft">
                  Open this direct link on your mobile browser (or scan QR code). Firebase cloud sync will automatically configure without manual script pasting:
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const shareUrl = generateFirebaseShareUrl(currentConfig);
                      navigator.clipboard.writeText(shareUrl);
                      setCopiedShareLink(true);
                      setTimeout(() => setCopiedShareLink(false), 3000);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-ink/[0.04] hover:bg-ink/10 text-ink font-medium text-xs border border-rule transition-colors cursor-pointer"
                  >
                    {copiedShareLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-income" />
                        <span className="text-income">Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-ink-soft" />
                        <span>Copy Link to Mobile</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowQrCode(!showQrCode)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-ink/[0.04] hover:bg-ink/10 text-ink text-xs border border-rule transition-colors cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-warn" />
                    <span>{showQrCode ? 'Hide QR Code' : 'Scan QR Code with Phone Camera'}</span>
                  </button>
                </div>

                {showQrCode && (
                  <div className="p-3 bg-sheet rounded-panel flex flex-col items-center justify-center gap-2 w-fit mx-auto mt-2">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
                        generateFirebaseShareUrl(currentConfig)
                      )}`}
                      alt="Scan with mobile camera to connect Firebase"
                      className="w-40 h-40"
                    />
                    <p className="text-xs text-ink font-semibold text-center">
                      Point your mobile camera at this QR code to connect instantly
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Step by Step Guide in English */}
              <div className="p-4 rounded-panel bg-ink/[0.04] border border-rule space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <span>3-Step Firebase Setup Guide (100% Free)</span>
                  </h4>
                  <a
                    href="https://console.firebase.google.com"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-warn hover:underline font-semibold"
                  >
                    <span>Open Firebase Console</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <ol className="text-xs text-ink space-y-2.5 list-decimal list-inside leading-relaxed">
                  <li>
                    <strong>Create Free Project</strong>: Go to{' '}
                    <a
                      href="https://console.firebase.google.com"
                      target="_blank"
                      rel="noreferrer"
                      className="text-warn underline font-medium"
                    >
                      console.firebase.google.com
                    </a>
                    , click <em>"Add project"</em> and enter a name (e.g. <code>expenses-tracker</code>).
                  </li>
                  <li>
                    <strong>Enable Features (2 Minutes)</strong>:
                    <ul className="list-disc list-inside pl-4 pt-1 space-y-1 text-ink-soft text-xs">
                      <li>
                        In left sidebar, select <strong>Build &gt; Authentication</strong> &gt; click <em>Get Started</em> &gt; enable <strong>Email/Password</strong>.
                      </li>
                      <li>
                        In left sidebar, select <strong>Build &gt; Firestore Database</strong> &gt; click <em>Create database</em> &gt; choose <em>Start in test mode</em> &gt; click Create.
                      </li>
                    </ul>
                  </li>
                  <li>
                    <strong>Get Web Config</strong>:
                    <p className="pl-4 pt-0.5 text-ink-soft text-xs">
                      On project overview, click Web icon (<code>&lt;/&gt;</code>) to register web app. Copy the <code>firebaseConfig</code> object shown, then paste it below:
                    </p>
                  </li>
                </ol>
              </div>

              {/* Paste Form */}
              <form onSubmit={handleSave} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Paste Firebase Config
                  </label>
                  <textarea
                    value={inputConfig}
                    onChange={(e) => setInputConfig(e.target.value)}
                    placeholder={`Sample snippet:\nconst firebaseConfig = {\n apiKey: "AIzaSy...",\n authDomain: "myproject.firebaseapp.com",\n projectId: "myproject",\n ...\n};`}
                    rows={6}
                    className="w-full bg-ink/[0.04] border border-rule focus:border-rule rounded-panel p-3 text-xs text-ink placeholder:text-ink-soft focus:outline-none leading-relaxed"
                    required
                  />
                  <p className="text-xs text-ink-soft mt-1">
                    Auto-parsed format: accepts standard JavaScript snippets <code>const firebaseConfig = ...</code> or raw JSON.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-panel font-semibold text-sm text-on-accent hover:opacity-95 transition-all cursor-pointer disabled:opacity-50 bg-warn"
                >
                  <Flame className="w-4 h-4 fill-on-accent" />
                  <span>{isSaving ? 'Connecting...' : 'Save & Enable Real-Time Sync'}</span>
                </button>
              </form>
            </>
          )}

          {/* Security & Free Guarantee Note */}
          <div className="p-3.5 rounded-panel bg-ink/[0.04] border border-rule flex items-start gap-2.5 text-xs text-ink-soft">
            <ShieldCheck className="w-4 h-4 text-income shrink-0 mt-0.5" />
            <div>
              <p className="text-ink font-semibold text-xs">100% Free &amp; Secure</p>
              <p className="text-xs text-ink-soft mt-0.5 leading-relaxed">
                Firebase's free tier (Spark Plan) covers up to 50,000 reads and 20,000 writes per day — more than enough for lifetime personal financial tracking.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 p-3 sm:p-4 bg-ink/[0.04] border-t border-rule flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-panel text-xs sm:text-sm font-semibold text-ink-soft hover:text-ink bg-ink/10 hover:bg-ink/10 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
