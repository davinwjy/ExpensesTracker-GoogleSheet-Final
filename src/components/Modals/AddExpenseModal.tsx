import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Check,
  RotateCcw,
  AlertCircle,
  CopyCheck,
  ArrowDownRight,
  ArrowUpRight,
  Loader2,
  Plus,
  Wallet,
  Banknote,
  Tag,
  Calendar,
  FileText,
  Camera,
  Upload,
  ClipboardPaste,
  ScanLine,
  Sparkles,
  ZoomIn,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ReceiptCameraOverlay } from '../ReceiptCameraOverlay';
import { useFinance } from '../../context/FinanceContext';
import type { Transaction } from '../../types';
import { findLikelyDuplicate } from '../../lib/duplicateCheck';
import { learnedCategoryFor } from '../../lib/categoryMemory';
import { keywordCategoryFor } from '../../lib/categoryKeywords';
import {
  consumePendingSharedImage,
  hasPendingSharedImage,
  setPendingSharedImage,
  subscribePendingSharedImage,
} from '../../lib/launchActions';
import { clearNativeSharedImage } from '../../lib/nativeBridge';
import {
  formatIdr,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  getLocalDateString,
} from '../../lib/formatters';
import { api } from '../../lib/api';
import { learnMerchantCategory } from '../../lib/localReceiptOcr';
import {
  compressReceiptImage,
  isSupportedImageBlob,
  type CompressedReceiptImage,
} from '../../lib/imageUtils';
import { SheetGrabber } from '../SheetGrabber';
import { useBackClose } from '../../lib/backStack';

export const AddExpenseModal: React.FC = () => {
  const { user } = useAuth();
  const {
    isAddExpenseOpen,
    setIsAddExpenseOpen,
    transactionInitialType,
    transactionInitialScanOpen,
    setTransactionInitialScanOpen,
    accounts,
    addTransaction,
    editingTransaction,
    setEditingTransaction,
    updateTransaction,
    showNotification,
    expenseCategories,
    incomeCategories,
    setIsCategoryModalOpen,
    transactions,
  } = useFinance();

  const cameraInputId = 'wt-receipt-camera-input';
  const uploadInputId = 'wt-receipt-upload-input';

  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState<string>('');
  const [accountId, setAccountId] = useState<string>('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [date, setDate] = useState<string>(getLocalDateString());
  const [notes, setNotes] = useState<string>('');
  // Category picked from the user's own history for this merchant (shown as a small hint).
  // Why the category was picked for the user: their own history, or keyword rules.
  const [categoryHint, setCategoryHint] = useState<'' | 'history' | 'keyword'>('');
  const categoryTouchedRef = useRef(false);
  // "Looks like this is already recorded": a matching transaction found on save, and whether the user chose to save anyway.
  const [duplicateMatch, setDuplicateMatch] = useState<Transaction | null>(null);
  const duplicateConfirmedRef = useRef(false);
  // Editing the amount, date, note, account or type invalidates the warning and the "save anyway" choice.
  useEffect(() => {
    setDuplicateMatch(null);
    duplicateConfirmedRef.current = false;
  }, [amount, date, notes, accountId, type]);
  const [error, setError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // AI Bill & Payment Scanner State
  const [isScannerExpanded, setIsScannerExpanded] = useState(false);
  const [scanStatus, setScanStatus] = useState<'idle' | 'compressing' | 'scanning' | 'success' | 'error'>('idle');
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string>('');
  const [scanError, setScanError] = useState<string>('');
  const [scanConfidence, setScanConfidence] = useState<'high' | 'medium' | 'low' | null>(null);
  const [scanSource, setScanSource] = useState<'ai' | 'ocr' | null>(null);
  const [scanFallbackReason, setScanFallbackReason] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [showReceiptPreviewModal, setShowReceiptPreviewModal] = useState(false);
  useBackClose(showReceiptPreviewModal && !!scanPreviewUrl, () => setShowReceiptPreviewModal(false));
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState(false);
  /** Opened from "Scan Bill": the camera came up first, so closing it closes the whole form. */
  const directScanRef = useRef(false);
  const [isLiveCameraReady, setIsLiveCameraReady] = useState(false);
  const [isPasteBoxOpen, setIsPasteBoxOpen] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const pasteBoxRef = useRef<HTMLDivElement | null>(null);
  const lastCompressedImageRef = useRef<CompressedReceiptImage | null>(null);
  const scanGenerationRef = useRef<number>(0);

  const isTouchMobile = React.useMemo(() => {
    if (typeof window === 'undefined') return false;
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }, []);

  const getSelectableAccountsForType = React.useCallback(
    (targetType: 'expense' | 'income') => {
      if (targetType === 'expense') {
        return accounts;
      }
      return accounts.filter((acc) => {
        if (acc.type === 'credit_card' || acc.type === 'paylater') {
          if (
            editingTransaction &&
            editingTransaction.accountId === acc.id &&
            editingTransaction.type === 'income'
          ) {
            return true;
          }
          return (Number(acc.balance) || 0) > 0;
        }
        return true;
      });
    },
    [accounts, editingTransaction]
  );

  const selectableAccounts = React.useMemo(
    () => getSelectableAccountsForType(type),
    [getSelectableAccountsForType, type]
  );

  const wasOpenRef = React.useRef(false);
  const lastEditingTxIdRef = React.useRef<string | null | undefined>(undefined);

  const stopLiveCamera = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsLiveCameraReady(false);
    setIsLiveCameraOpen(false);
  }, []);

  const clearScanState = useCallback(() => {
    scanGenerationRef.current += 1;
    stopLiveCamera();
    setScanStatus('idle');
    setScanPreviewUrl('');
    setScanError('');
    setScanConfidence(null);
    setScanSource(null);
    setScanFallbackReason('');
    setIsDragOver(false);
    setShowReceiptPreviewModal(false);
    setIsPasteBoxOpen(false);
    lastCompressedImageRef.current = null;
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (uploadInputRef.current) uploadInputRef.current.value = '';
  }, [stopLiveCamera]);

  // Clean form ONLY on modal open or when editingTransaction changes, preserving typed inputs during background sync
  useEffect(() => {
    if (isAddExpenseOpen) {
      const isFreshOpen = !wasOpenRef.current;
      const currentEditingId = editingTransaction ? editingTransaction.id : null;
      const isEditingTxChanged = currentEditingId !== lastEditingTxIdRef.current;

      if (isFreshOpen || isEditingTxChanged) {
        setIsSubmitting(false);
        wasOpenRef.current = true;
        lastEditingTxIdRef.current = currentEditingId;
        clearScanState();
        setIsScannerExpanded(!editingTransaction && Boolean(transactionInitialScanOpen));
        // "Scan Bill" goes straight to the in-app camera instead of showing the form first,
        // but not when an image was shared to the app: that image is scanned instead.
        const openCameraNow =
          !editingTransaction &&
          Boolean(transactionInitialScanOpen) &&
          !hasPendingSharedImage() &&
          typeof navigator !== 'undefined' &&
          typeof navigator.mediaDevices?.getUserMedia === 'function';
        directScanRef.current = openCameraNow;
        if (openCameraNow) setIsLiveCameraOpen(true);
        setCategoryHint('');
        categoryTouchedRef.current = Boolean(editingTransaction);
        setDuplicateMatch(null);
        duplicateConfirmedRef.current = false;

        if (editingTransaction) {
          const txType = editingTransaction.type === 'income' ? 'income' : 'expense';
          setType(txType);
          setAmount(editingTransaction.amount.toString());
          setAccountId(editingTransaction.accountId);
          const fallbackCat =
            txType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0];
          setCategory(editingTransaction.category || fallbackCat);
          setDate(editingTransaction.date);
          setNotes(editingTransaction.notes || '');
        } else {
          const initType = transactionInitialScanOpen ? 'expense' : transactionInitialType || 'expense';
          const validAccs = getSelectableAccountsForType(initType);
          const defaultAcc = validAccs.length > 0 ? validAccs[0] : undefined;
          setType(initType);
          setAmount('');
          setAccountId(defaultAcc ? defaultAcc.id : '');
          if (initType === 'income') {
            const isCreditAcc =
              defaultAcc &&
              (defaultAcc.type === 'credit_card' || defaultAcc.type === 'paylater');
            setCategory(isCreditAcc ? 'Cashback & Refunds' : INCOME_CATEGORIES[0]);
          } else {
            setCategory(EXPENSE_CATEGORIES[0]);
          }
          setDate(getLocalDateString());
          setNotes('');
        }
        setError('');
      }
    } else {
      wasOpenRef.current = false;
      lastEditingTxIdRef.current = undefined;
      clearScanState();
      setIsScannerExpanded(false);
    }
  }, [
    isAddExpenseOpen,
    editingTransaction,
    transactionInitialType,
    transactionInitialScanOpen,
    getSelectableAccountsForType,
    clearScanState,
  ]);

  // If modal opened while accounts were still empty and sync finishes, bind default account without resetting user inputs
  useEffect(() => {
    if (isAddExpenseOpen && !accountId && selectableAccounts.length > 0) {
      setAccountId(selectableAccounts[0].id);
    }
  }, [isAddExpenseOpen, accountId, selectableAccounts]);

  const runReceiptExtraction = useCallback(
    async (compressed: CompressedReceiptImage) => {
      const requestGen = scanGenerationRef.current;
      setScanStatus('scanning');
      setScanError('');
      setError('');

      try {
        const categoriesToMatch =
          expenseCategories.length > 0 ? expenseCategories : [...EXPENSE_CATEGORIES];
        const { result } = await api.scanReceiptImage({
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
          categories: categoriesToMatch,
          todayDate: getLocalDateString(),
          userEmail: user?.email,
          userId: user?.id,
          previewDataUrl: compressed.previewDataUrl,
          ocrDataUrl: compressed.ocrDataUrl,
          getOcrDataUrl: compressed.getOcrDataUrl,
        });

        if (requestGen !== scanGenerationRef.current) return;

        // Scope: expenses only — ensure modal switches cleanly to expense mode
        setType('expense');
        const validExpenseAccs = getSelectableAccountsForType('expense');
        if (validExpenseAccs.length > 0 && !validExpenseAccs.some((a) => a.id === accountId)) {
          setAccountId(validExpenseAccs[0].id);
        }

        if (result.amount && result.amount > 0) {
          setAmount(String(Math.round(result.amount)));
        }
        // Prefer the category the user used before for this merchant over the AI's guess.
        const learned = learnedCategoryFor(result.notes, transactions, categoriesToMatch, 'expense');
        if (learned) {
          setCategory(learned);
          setCategoryHint(learned !== result.category ? 'history' : '');
          categoryTouchedRef.current = false;
        } else if (result.category) {
          setCategory(result.category);
          setCategoryHint('');
        }
        if (result.date && /^\d{4}-\d{2}-\d{2}$/.test(result.date)) {
          setDate(result.date);
        }
        if (result.notes) {
          setNotes(result.notes);
        }

        setScanConfidence(result.confidence || 'medium');
        setScanSource(result.source || 'ai');
        setScanFallbackReason(result.source === 'ocr' ? result.aiUnavailableReason || '' : '');
        setScanStatus('success');
      } catch (err: any) {
        if (requestGen !== scanGenerationRef.current) return;
        setScanError(err?.message || 'Failed to read receipt image. Try a clearer photo.');
        setScanStatus('error');
      }
    },
    [expenseCategories, getSelectableAccountsForType, accountId, user?.email, transactions]
  );

  const processReceiptBlob = useCallback(
    async (blob: Blob) => {
      if (isSubmitting) return;
      const requestGen = ++scanGenerationRef.current;
      setScanStatus('compressing');
      setScanError('');
      setError('');
      setScanConfidence(null);

      try {
        let sourceBlob: Blob = blob;
        const normalizedMime =
          blob.type && blob.type !== 'application/octet-stream' ? blob.type : 'image/jpeg';

        // Copy bytes when supported so resetting the input element cannot invalidate WebKit File references,
        // while falling back directly to the Blob if an Android content:// URI rejects arrayBuffer().
        if (typeof blob.arrayBuffer === 'function') {
          try {
            const buffer = await blob.arrayBuffer();
            if (buffer.byteLength > 0) {
              sourceBlob = new File([buffer], (blob as File).name || 'receipt.jpg', {
                type: normalizedMime,
              });
            }
          } catch {
            sourceBlob = blob;
          }
        }

        const compressed = await compressReceiptImage(sourceBlob);
        if (requestGen !== scanGenerationRef.current) return;
        lastCompressedImageRef.current = compressed;
        setScanPreviewUrl(compressed.previewDataUrl);
        await runReceiptExtraction(compressed);
      } catch (err: any) {
        if (requestGen !== scanGenerationRef.current) return;
        setScanError(err?.message || 'Could not process the selected image.');
        setScanStatus('error');
      } finally {
        if (cameraInputRef.current) cameraInputRef.current.value = '';
        if (uploadInputRef.current) uploadInputRef.current.value = '';
      }
    },
    [isSubmitting, runReceiptExtraction]
  );

  // An image shared to the app (Android "Share" menu or the installed PWA) is scanned right away.
  const sharedScanInFlightRef = useRef<Blob | null>(null);
  useEffect(() => {
    if (!isAddExpenseOpen || editingTransaction) return;
    const runPending = () => {
      const blob = consumePendingSharedImage();
      if (!blob) return;
      // A share that arrives while the camera is up replaces it.
      directScanRef.current = false;
      stopLiveCamera();
      sharedScanInFlightRef.current = blob;
      setIsScannerExpanded(true);
      void processReceiptBlob(blob).finally(() => {
        if (sharedScanInFlightRef.current === blob) {
          sharedScanInFlightRef.current = null;
          // The native share is kept until it is scanned; it can be dropped now.
          void clearNativeSharedImage();
        }
      });
    };
    runPending();
    return subscribePendingSharedImage(runPending);
  }, [isAddExpenseOpen, editingTransaction, processReceiptBlob, stopLiveCamera]);

  // If the app re-renders this modal from scratch mid-scan (e.g. right after login),
  // hand the shared image back so the new instance scans it instead of losing it.
  useEffect(
    () => () => {
      const blob = sharedScanInFlightRef.current;
      sharedScanInFlightRef.current = null;
      if (blob) setPendingSharedImage(blob);
    },
    []
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    if (file) {
      void processReceiptBlob(file);
    }
  };

  const handleCameraButtonClick = () => {
    if (isSubmitting) return;
    setScanError('');
    // In-app camera with live receipt frame detection; native camera picker when unsupported.
    if (typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function') {
      setIsLiveCameraOpen(true);
      return;
    }
    cameraInputRef.current?.click();
  };

  const handleLiveCameraCapture = useCallback(
    (blob: Blob) => {
      directScanRef.current = false;
      setIsLiveCameraOpen(false);
      void processReceiptBlob(blob);
    },
    [processReceiptBlob]
  );

  // Ensure camera stream stops if modal closes or component unmounts
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const dataUrlToBlob = useCallback((dataUrl: string): Blob | null => {
    try {
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/i);
      if (!match) return null;
      const mime = match[1];
      const binaryStr = atob(match[2]);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    } catch {
      return null;
    }
  }, []);

  const extractImageBlobFromSrc = useCallback(
    async (src: string): Promise<Blob | null> => {
      if (!src) return null;
      if (src.startsWith('data:image/')) {
        return dataUrlToBlob(src);
      }
      if (src.startsWith('blob:')) {
        try {
          const res = await fetch(src);
          const blob = await res.blob();
          return isSupportedImageBlob(blob) ? blob : null;
        } catch {
          return null;
        }
      }
      return null;
    },
    [dataUrlToBlob]
  );

  const extractImageFromDataTransfer = useCallback(
    async (dt: DataTransfer | null | undefined): Promise<Blob | null> => {
      if (!dt) return null;

      if (dt.items) {
        for (let i = 0; i < dt.items.length; i++) {
          const item = dt.items[i];
          if (item.kind === 'file') {
            const file = item.getAsFile();
            if (file && isSupportedImageBlob(file)) {
              return file;
            }
          }
        }
      }

      if (dt.files && dt.files.length > 0) {
        for (let i = 0; i < dt.files.length; i++) {
          const candidate = dt.files[i];
          if (isSupportedImageBlob(candidate)) {
            return candidate;
          }
        }
      }

      // Some mobile/desktop apps paste an image as HTML (<img src="data:image/..."> or blob:)
      try {
        const html = dt.getData('text/html');
        if (html) {
          const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
          if (imgMatch?.[1]) {
            const blob = await extractImageBlobFromSrc(imgMatch[1]);
            if (blob) return blob;
          }
        }
        const plain = dt.getData('text/plain')?.trim();
        if (plain && plain.startsWith('data:image/')) {
          const blob = dataUrlToBlob(plain);
          if (blob) return blob;
        }
      } catch {
        // Ignore clipboard getData restrictions
      }

      return null;
    },
    [dataUrlToBlob, extractImageBlobFromSrc]
  );

  // Focus mobile paste zone automatically when opened so Gboard/Samsung clipboard & long-press Paste work immediately
  useEffect(() => {
    if (isPasteBoxOpen && pasteBoxRef.current) {
      const timer = setTimeout(() => {
        pasteBoxRef.current?.focus();
      }, 40);
      return () => clearTimeout(timer);
    }
  }, [isPasteBoxOpen]);

  const handleClipboardButtonPaste = async () => {
    if (isSubmitting) return;
    setScanError('');
    setScanStatus('idle');

    // 1. Try direct Clipboard API read (works on Chrome desktop & Android Chrome when permission granted)
    if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            setIsPasteBoxOpen(false);
            await processReceiptBlob(blob);
            return;
          }
          if (item.types.includes('text/html')) {
            const htmlBlob = await item.getType('text/html');
            const html = await htmlBlob.text();
            const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
            if (imgMatch?.[1]) {
              const imgBlob = await extractImageBlobFromSrc(imgMatch[1]);
              if (imgBlob) {
                setIsPasteBoxOpen(false);
                await processReceiptBlob(imgBlob);
                return;
              }
            }
          }
        }
      } catch {
        // Blocked by browser/WebView/iframe permission policy -> open mobile tap-and-paste zone below
      }
    }

    // 2. Fallback to interactive Paste Box (enables mobile long-press "Paste" & Android Gboard/Samsung keyboard clipboard strip)
    setIsScannerExpanded(true);
    setIsPasteBoxOpen(true);
  };

  const handlePasteZonePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const imageBlob = await extractImageFromDataTransfer(e.clipboardData);
    if (pasteBoxRef.current) {
      pasteBoxRef.current.innerHTML = '';
    }
    if (imageBlob) {
      setIsPasteBoxOpen(false);
      await processReceiptBlob(imageBlob);
    } else {
      setScanError('Clipboard contains text only — copy an image/screenshot first, then paste.');
      setScanStatus('error');
    }
  };

  const handlePasteZoneBeforeInput = async (e: React.FormEvent<HTMLDivElement>) => {
    const inputEvt = e.nativeEvent as unknown as InputEvent & { dataTransfer?: DataTransfer | null };
    if (inputEvt?.dataTransfer) {
      const imageBlob = await extractImageFromDataTransfer(inputEvt.dataTransfer);
      if (imageBlob) {
        e.preventDefault();
        if (pasteBoxRef.current) pasteBoxRef.current.innerHTML = '';
        setIsPasteBoxOpen(false);
        await processReceiptBlob(imageBlob);
      }
    }
  };

  const handlePasteZoneInput = async () => {
    const el = pasteBoxRef.current;
    if (!el) return;
    const imgEl = el.querySelector('img');
    if (imgEl?.src) {
      const src = imgEl.src;
      el.innerHTML = '';
      const blob = await extractImageBlobFromSrc(src);
      if (blob) {
        setIsPasteBoxOpen(false);
        await processReceiptBlob(blob);
        return;
      }
    }
    // Strip any typed text so the paste box stays clean
    el.innerHTML = '';
  };

  // Global clipboard paste support while modal is open for new transactions
  useEffect(() => {
    if (!isAddExpenseOpen || editingTransaction) return;

    const handleWindowPaste = async (e: ClipboardEvent) => {
      // If paste target is inside the dedicated paste zone, its own handler handles it
      if (pasteBoxRef.current && e.target instanceof Node && pasteBoxRef.current.contains(e.target)) {
        return;
      }
      const imageBlob = await extractImageFromDataTransfer(e.clipboardData);
      if (imageBlob) {
        e.preventDefault();
        setIsScannerExpanded(true);
        setIsPasteBoxOpen(false);
        void processReceiptBlob(imageBlob);
      }
    };

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [isAddExpenseOpen, editingTransaction, extractImageFromDataTransfer, processReceiptBlob]);

  const resetForm = () => {
    setIsSubmitting(false);
    clearScanState();
    const initType = transactionInitialType || 'expense';
    const validAccs = getSelectableAccountsForType(initType);
    const defaultAcc = validAccs.length > 0 ? validAccs[0] : undefined;
    setType(initType);
    setAmount('');
    setAccountId(defaultAcc ? defaultAcc.id : '');
    if (initType === 'income') {
      const isCreditAcc =
        defaultAcc &&
        (defaultAcc.type === 'credit_card' || defaultAcc.type === 'paylater');
      setCategory(isCreditAcc ? 'Cashback & Refunds' : INCOME_CATEGORIES[0]);
    } else {
      setCategory(EXPENSE_CATEGORIES[0]);
    }
    setDate(getLocalDateString());
    setNotes('');
    setError('');
  };

  const handleTypeChange = (newType: 'expense' | 'income') => {
    if (newType === type) return;
    setType(newType);
    const validAccs = getSelectableAccountsForType(newType);
    let nextAcc = validAccs.find((a) => a.id === accountId);
    if (!nextAcc) {
      nextAcc = validAccs.length > 0 ? validAccs[0] : undefined;
      setAccountId(nextAcc ? nextAcc.id : '');
    }

    if (newType === 'income') {
      const isCreditAcc =
        nextAcc && (nextAcc.type === 'credit_card' || nextAcc.type === 'paylater');
      if (isCreditAcc) {
        setCategory('Cashback & Refunds');
      } else if (!incomeCategories.includes(category)) {
        setCategory(incomeCategories[0] || INCOME_CATEGORIES[0]);
      }
    } else {
      if (!expenseCategories.includes(category)) {
        setCategory(expenseCategories[0] || EXPENSE_CATEGORIES[0]);
      }
    }
  };

  const handleAccountChange = (newAccountId: string) => {
    setAccountId(newAccountId);
    const nextAcc = accounts.find((a) => a.id === newAccountId);
    if (
      type === 'income' &&
      nextAcc &&
      (nextAcc.type === 'credit_card' || nextAcc.type === 'paylater')
    ) {
      setCategory('Cashback & Refunds');
    }
  };

  const handleClose = () => {
    resetForm();
    setEditingTransaction(null);
    setTransactionInitialScanOpen(false);
    setIsAddExpenseOpen(false);
  };

  const handleQuickAdd = (inc: number) => {
    const current = Number(amount) || 0;
    setAmount((current + inc).toString());
  };

  const selectedAccount = accounts.find((a) => a.id === accountId);

  const availableBalance = React.useMemo(() => {
    if (!selectedAccount) return 0;
    if (
      selectedAccount.type === 'credit_card' ||
      selectedAccount.type === 'paylater'
    ) {
      if (selectedAccount.creditLimit === undefined) return 0;
      let revertedDebt = selectedAccount.balance;
      if (
        editingTransaction &&
        editingTransaction.accountId === selectedAccount.id &&
        (editingTransaction.type === 'expense' ||
          editingTransaction.type === 'cc_debt')
      ) {
        revertedDebt = Math.max(0, revertedDebt - editingTransaction.amount);
      }
      return Math.max(0, selectedAccount.creditLimit - revertedDebt);
    }
    let revertedBal = selectedAccount.balance;
    if (
      editingTransaction &&
      editingTransaction.accountId === selectedAccount.id &&
      (editingTransaction.type === 'expense' ||
        editingTransaction.type === 'cc_debt')
    ) {
      revertedBal += editingTransaction.amount;
    }
    return revertedBal;
  }, [selectedAccount, editingTransaction]);

  const refundableDebt = React.useMemo(() => {
    if (!selectedAccount) return 0;
    if (
      selectedAccount.type === 'credit_card' ||
      selectedAccount.type === 'paylater'
    ) {
      let currentUsedDebt = Number(selectedAccount.balance) || 0;
      if (
        editingTransaction &&
        editingTransaction.accountId === selectedAccount.id &&
        editingTransaction.type === 'income'
      ) {
        currentUsedDebt += editingTransaction.amount;
      }
      return Math.max(0, currentUsedDebt);
    }
    return 0;
  }, [selectedAccount, editingTransaction]);

  const parsedNumAmount = Number(amount);
  const isInsufficientBalance = Boolean(
    type === 'expense' &&
      selectedAccount &&
      !isNaN(parsedNumAmount) &&
      parsedNumAmount > 0 &&
      parsedNumAmount > availableBalance
  );

  const isExceedingRefundableDebt = Boolean(
    type === 'income' &&
      selectedAccount &&
      (selectedAccount.type === 'credit_card' ||
        selectedAccount.type === 'paylater') &&
      !isNaN(parsedNumAmount) &&
      parsedNumAmount > 0 &&
      parsedNumAmount > refundableDebt
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');

    const parsedAmount = Number(amount);
    if (!parsedAmount || parsedAmount <= 0) {
      setError('Please enter a valid amount greater than 0');
      setIsSubmitting(false);
      return;
    }

    if (!accountId) {
      setError('Please select an account');
      setIsSubmitting(false);
      return;
    }

    if (type === 'expense' && selectedAccount) {
      if (parsedAmount > availableBalance) {
        if (
          selectedAccount.type === 'credit_card' ||
          selectedAccount.type === 'paylater'
        ) {
          setError(
            `Credit limit insufficient (${formatIdr(
              availableBalance
            )}). Expense amount ${formatIdr(parsedAmount)} cannot be submitted.`
          );
        } else {
          setError(
            `Insufficient balance (${formatIdr(
              availableBalance
            )}). Expense amount ${formatIdr(parsedAmount)} cannot be submitted.`
          );
        }
        setIsSubmitting(false);
        return;
      }
    }

    if (
      type === 'income' &&
      selectedAccount &&
      (selectedAccount.type === 'credit_card' ||
        selectedAccount.type === 'paylater')
    ) {
      if (parsedAmount > refundableDebt) {
        setError(
          `Refund amount (${formatIdr(
            parsedAmount
          )}) cannot exceed used credit limit (${formatIdr(refundableDebt)}).`
        );
        setIsSubmitting(false);
        return;
      }
    }

    // The user explicitly chose "Save anyway": give this entry its own key so the data layer's
    // exact-duplicate guard does not silently drop it.
    const forceSaveKey =
      !editingTransaction && duplicateConfirmedRef.current
        ? `confirmed_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
        : undefined;
    if (!editingTransaction && !duplicateConfirmedRef.current) {
      const dup = findLikelyDuplicate({ type, amount: parsedAmount, date, notes, accountId }, transactions);
      if (dup) {
        setDuplicateMatch(dup);
        setIsSubmitting(false);
        document.getElementById('expense-modal-form')?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    }
    duplicateConfirmedRef.current = false;

    try {
      if (editingTransaction) {
        await updateTransaction(editingTransaction.id, {
          type,
          amount: parsedAmount,
          accountId,
          category,
          date,
          notes,
        });
      } else {
        await addTransaction({
          type,
          amount: parsedAmount,
          accountId,
          category,
          date,
          notes,
          ...(forceSaveKey ? { idempotencyKey: forceSaveKey } : {}),
        });
      }

      if (type === 'expense' && scanStatus === 'success' && notes.trim() && category) {
        learnMerchantCategory(notes, category);
      }

      const targetAcc = accounts.find((a) => a.id === accountId);
      const accName = targetAcc ? targetAcc.name : 'Account';
      const isCreditRefund =
        type === 'income' &&
        targetAcc &&
        (targetAcc.type === 'credit_card' || targetAcc.type === 'paylater');
      showNotification({
        type: 'success',
        txType: type,
        title: editingTransaction
          ? isCreditRefund
            ? 'Credit Refund Updated'
            : type === 'expense'
            ? 'Expense Updated'
            : 'Income Updated'
          : isCreditRefund
          ? 'Credit Card Refund Recorded'
          : type === 'expense'
          ? 'Expense Recorded'
          : 'Income Recorded',
        message: notes?.trim() ? notes.trim() : undefined,
        amount: parsedAmount,
        category,
        accountName: accName,
        date,
      });

      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save transaction');
      setIsSubmitting(false);
    }
  };

  if (!isAddExpenseOpen) return null;

  const activeCategories: readonly string[] =
    type === 'income' ? incomeCategories : expenseCategories;
  const categoryOptions = activeCategories.includes(category)
    ? [...activeCategories]
    : [category, ...activeCategories];

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-exit className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      {/* Backdrop */}
      <div
        onClick={handleClose}
        className="fixed inset-0 bg-black/60 animate-in fade-in"
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-md bg-sheet border-t sm:border border-rule rounded-t-panel sm:rounded-panel flex flex-col max-h-[90vh] sm:max-h-[86vh] z-10 overflow-hidden animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95 text-ink">
        {/* Mobile Drag Handle */}
        <SheetGrabber />

        {/* Compact Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 pt-3 pb-2.5 border-b border-rule shrink-0">
          <div className="min-w-0">
            <h3 className="font-serif text-xl font-bold text-ink truncate">
              {editingTransaction ? 'Edit Transaction' : 'New Transaction'}
            </h3>
            <p className="text-xs text-ink-soft truncate">
              {editingTransaction
                ? 'Update details and account balance'
                : 'Record an expense or income'}
            </p>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={resetForm}
              disabled={isSubmitting}
              title="Reset form"
              className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-ink rounded-full bg-ink/5 hover:bg-ink/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              aria-label="Close modal"
              className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-ink rounded-full bg-ink/5 hover:bg-ink/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <form
          id="expense-modal-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 overscroll-contain"
        >
          {duplicateMatch && (
            <div role="alert" className="p-3 rounded-[16px] bg-warn/10 border border-warn/30 space-y-2.5">
              <div className="flex items-start gap-2">
                <CopyCheck className="w-4 h-4 shrink-0 text-warn mt-0.5" />
                <div className="min-w-0 text-xs text-ink">
                  <p className="font-semibold">Looks like this is already recorded</p>
                  <p className="text-ink-soft mt-0.5">
                    {formatIdr(duplicateMatch.amount)}
                    {duplicateMatch.notes ? ` · ${duplicateMatch.notes}` : ''}
                    {' · '}
                    {accounts.find((a) => a.id === duplicateMatch.accountId)?.name || 'Account'}
                    {' · '}
                    {duplicateMatch.date === date ? 'same date' : duplicateMatch.date}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setDuplicateMatch(null)}
                  className="h-8 px-3 rounded-full bg-ink/[0.05] hover:bg-ink/10 text-xs font-medium text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    duplicateConfirmedRef.current = true;
                    setDuplicateMatch(null);
                    (document.getElementById('expense-modal-form') as HTMLFormElement | null)?.requestSubmit();
                  }}
                  className="h-8 px-3.5 rounded-full bg-ink text-paper text-xs font-semibold cursor-pointer"
                >
                  Save anyway
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-control bg-expense/10 border border-rule text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {/* Segmented Type Selector */}
          <div className="grid grid-cols-2 p-1 bg-ink/5 rounded-full">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleTypeChange('expense')}
              className={`h-9 rounded-full text-[13px] font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                type === 'expense'
                  ? 'bg-sheet text-ink shadow-sm '
                  : 'text-ink-soft hover:text-ink '
              }`}
            >
              <ArrowUpRight
                className={`w-3.5 h-3.5 ${
                  type === 'expense' ? 'text-expense' : 'text-ink-soft'
                }`}
              />
              <span>Expense</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleTypeChange('income')}
              className={`h-9 rounded-full text-[13px] font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                type === 'income'
                  ? 'bg-sheet text-ink shadow-sm '
                  : 'text-ink-soft hover:text-ink '
              }`}
            >
              <ArrowDownRight
                className={`w-3.5 h-3.5 ${
                  type === 'income' ? 'text-income' : 'text-ink-soft'
                }`}
              />
              <span>Income</span>
            </button>
          </div>

          {/* Compact AI Bill & Payment Receipt Scanner (Expenses only, new transactions) */}
          {!editingTransaction && type === 'expense' && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const droppedFile = e.dataTransfer.files?.[0];
                if (droppedFile && isSupportedImageBlob(droppedFile)) {
                  void processReceiptBlob(droppedFile);
                } else if (droppedFile) {
                  setScanError('Please drop a valid image file (PNG, JPG, WebP, or HEIC).');
                  setScanStatus('error');
                }
              }}
              className={`rounded-panel border transition-colors ${
                isDragOver
                  ? 'bg-accent/10 border-accent/30'
                  : scanStatus === 'error'
                  ? 'bg-expense/5 border-rule'
                  : scanStatus === 'success'
                  ? 'bg-income/5 border-rule'
                  : 'bg-ink/[0.04] border-dashed border-rule '
              } px-2.5 py-2 space-y-2`}
            >
              {scanStatus === 'compressing' || scanStatus === 'scanning' ? (
                <div className="flex items-center gap-2.5">
                  {scanPreviewUrl ? (
                    <img
                      src={scanPreviewUrl}
                      alt="Scanning receipt"
                      className="w-9 h-9 rounded-control object-cover border border-rule shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-control bg-accent/10 flex items-center justify-center shrink-0">
                      <ScanLine className="w-4 h-4 text-ink animate-pulse" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-ink shrink-0" />
                      <span className="truncate">
                        {scanStatus === 'compressing'
                          ? 'Preparing image...'
                          : 'AI reading receipt details...'}
                      </span>
                    </div>
                    <p className="text-xs text-ink-soft truncate">
                      Detecting total amount, category, date & merchant
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={clearScanState}
                    title="Cancel scan"
                    className="w-7 h-7 rounded-control flex items-center justify-center text-ink-soft hover:text-ink hover:bg-ink/10 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : scanStatus === 'success' ? (
                <div className="flex items-center gap-2.5">
                  {scanPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => setShowReceiptPreviewModal(true)}
                      title="View bill image"
                      className="relative w-9 h-9 rounded-control overflow-hidden border border-rule shrink-0 group cursor-pointer"
                    >
                      <img
                        src={scanPreviewUrl}
                        alt="Scanned bill"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <ZoomIn className="w-3.5 h-3.5 text-ink" />
                      </span>
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-income">
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>
                        {scanSource === 'ocr'
                          ? 'On-Device Scan — Review & Save'
                          : 'AI Filled — Review & Save'}
                      </span>
                      {(scanConfidence === 'low' || scanSource === 'ocr') && (
                        <span className="text-xs font-normal text-warn">
                          (Verify digits)
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs ${scanSource === 'ocr' && scanFallbackReason ? 'text-warn line-clamp-2' : 'text-ink-soft truncate'}`}
                      title={scanSource === 'ocr' && scanFallbackReason ? scanFallbackReason : undefined}
                    >
                      {scanSource === 'ocr' && scanFallbackReason
                        ? `AI off: ${scanFallbackReason}`
                        : 'Tap thumbnail to inspect or pick another bill'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <label
                      htmlFor={uploadInputId}
                      title="Scan another bill"
                      className="h-7 px-2 rounded-control text-xs font-medium bg-sheet border border-rule text-ink hover:bg-ink/[0.06] cursor-pointer inline-flex items-center select-none"
                    >
                      Rescan
                    </label>
                    <button
                      type="button"
                      onClick={clearScanState}
                      title="Clear scanned image"
                      className="w-7 h-7 rounded-control flex items-center justify-center text-ink-soft hover:text-ink hover:bg-ink/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ScanLine className="w-3.5 h-3.5 text-ink shrink-0" />
                      <span className="text-xs font-semibold text-ink truncate">
                        AI Scan Bill<span className="hidden sm:inline"> / Payment</span>
                      </span>
                      <span className="hidden sm:inline text-xs text-ink-soft truncate">
                        · Ctrl+V to paste
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleCameraButtonClick}
                        title="Take photo with camera"
                        className="h-7 px-2 rounded-control bg-accent hover:opacity-90 text-on-accent text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Camera className="w-3 h-3 shrink-0" />
                        <span>Camera</span>
                      </button>
                      <label
                        htmlFor={uploadInputId}
                        title="Upload image or payment screenshot"
                        className={`h-7 px-2 rounded-control bg-sheet hover:bg-ink/[0.06] text-ink border border-rule text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer select-none ${
                          isSubmitting ? 'opacity-50 pointer-events-none' : ''
                        }`}
                      >
                        <Upload className="w-3 h-3 shrink-0" />
                        <span>Upload</span>
                      </label>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleClipboardButtonPaste}
                        title="Paste screenshot from clipboard"
                        aria-label="Paste screenshot from clipboard"
                        className={`w-7 h-7 rounded-control border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 ${
                          isPasteBoxOpen
                            ? 'bg-accent/15 border-accent/30 text-accent '
                            : 'bg-sheet hover:bg-ink/[0.06] text-ink border-rule '
                        }`}
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                  </div>

                  {isPasteBoxOpen && (
                    <div className="relative rounded-control border border-accent/30 bg-accent/8 px-2.5 py-2 flex items-center gap-2">
                      <div
                        ref={pasteBoxRef}
                        contentEditable
                        suppressContentEditableWarning
                        role="textbox"
                        aria-label="Tap and paste receipt image here"
                        onPaste={handlePasteZonePaste}
                        onBeforeInput={handlePasteZoneBeforeInput}
                        onInput={handlePasteZoneInput}
                        className="flex-1 min-h-[28px] flex items-center text-xs text-ink outline-none select-text cursor-text empty:before:content-[attr(data-placeholder)] empty:before:text-ink"
                        data-placeholder={
                          isTouchMobile
                            ? 'Tap or long-press here to Paste image from keyboard / clipboard'
                            : 'Press Ctrl+V / Cmd+V here to paste your receipt image'
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setIsPasteBoxOpen(false)}
                        title="Close paste box"
                        className="w-6 h-6 rounded-control flex items-center justify-center text-ink hover:text-ink shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {isScannerExpanded && scanStatus === 'idle' && !isPasteBoxOpen && (
                    <p className="text-xs text-ink-soft">
                      Snap a paper bill, upload a QRIS/transfer proof, or tap Paste to insert a copied screenshot.
                    </p>
                  )}

                  {scanStatus === 'error' && scanError && (
                    <div className="flex items-center justify-between gap-2 pt-1 text-xs text-expense">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
                        <span className="truncate sm:whitespace-normal">{scanError}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {lastCompressedImageRef.current && (
                          <button
                            type="button"
                            onClick={() => {
                              if (lastCompressedImageRef.current) {
                                void runReceiptExtraction(lastCompressedImageRef.current);
                              }
                            }}
                            className="px-1.5 py-0.5 rounded-control bg-expense/15 hover:bg-expense/25 text-xs font-semibold text-expense cursor-pointer"
                          >
                            Retry
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={clearScanState}
                          title="Dismiss error"
                          className="p-0.5 text-expense hover:text-expense cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Amount (same field size as Account / Category / Date) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-ink-soft">
              <label htmlFor="tx-amount-input" className="font-medium text-ink flex items-center gap-1">
                <Banknote className="w-3 h-3 text-ink-soft" />
                <span>{type === 'expense' ? 'Expense Amount' : 'Income Amount'}</span>
              </label>
              {amount && !isNaN(Number(amount)) && Number(amount) > 0 && (
                <span
                  className={` font-semibold tabular-nums ${
                    type === 'expense'
                      ? 'text-ink '
                      : 'text-income '
                  }`}
                >
                  {formatIdr(Number(amount))}
                </span>
              )}
            </div>

            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-ink-soft select-none">
                Rp
              </span>
              <input
                id="tx-amount-input"
                type="number"
                min="0"
                step="any"
                disabled={isSubmitting}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="50,000"
                className={`w-full h-11 bg-ink/[0.04] border rounded-[14px] pl-9 pr-3 text-base font-semibold text-ink placeholder:text-ink-soft placeholder:font-normal focus:outline-none tabular-nums transition-colors disabled:opacity-60 ${
                  isInsufficientBalance || isExceedingRefundableDebt
                    ? 'border-expense/60 focus:border-expense'
                    : 'border-transparent focus:border-accent'
                }`}
                required
                autoFocus={!isTouchMobile && !transactionInitialScanOpen}
              />
            </div>

            {/* Quick Add Chips (one scrollable row on narrow screens) */}
            <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mx-0.5 px-0.5">
              {[10000, 50000, 100000, 250000, 500000, 1000000, 5000000].map(
                (inc) => (
                  <button
                    key={inc}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleQuickAdd(inc)}
                    className="shrink-0 px-2.5 h-7 rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] text-xs font-medium text-ink-soft transition-colors cursor-pointer tabular-nums disabled:opacity-40"
                  >
                    +{inc >= 1000000 ? `${inc / 1000000}M` : `${inc / 1000}k`}
                  </button>
                )
              )}
            </div>

            {/* Balance / Limit Warning */}
            {isInsufficientBalance && (
              <div className="flex items-center gap-1.5 text-expense text-xs">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Exceeds available balance by{' '}
                  <strong className=" tabular-nums">
                    {formatIdr(parsedNumAmount - availableBalance)}
                  </strong>
                </span>
              </div>
            )}

            {isExceedingRefundableDebt && (
              <div className="flex items-center gap-1.5 text-expense text-xs">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Refund exceeds used credit limit (max{' '}
                  <strong className=" tabular-nums">
                    {formatIdr(refundableDebt)}
                  </strong>
                  )
                </span>
              </div>
            )}
          </div>

          {/* Account Selector */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink flex items-center gap-1">
                <Wallet className="w-3 h-3 text-ink-soft" />
                <span>{type === 'expense' ? 'From Account' : 'To Account'}</span>
              </label>

              {selectedAccount && (
                <span className="text-xs text-ink-soft">
                  {selectedAccount.type === 'credit_card' ||
                  selectedAccount.type === 'paylater'
                    ? type === 'income'
                      ? 'Used Debt: '
                      : 'Available: '
                    : 'Balance: '}
                  <strong
                    className={` tabular-nums ${
                      isInsufficientBalance || isExceedingRefundableDebt
                        ? 'text-expense '
                        : 'text-income '
                    }`}
                  >
                    {formatIdr(
                      (selectedAccount.type === 'credit_card' ||
                        selectedAccount.type === 'paylater') &&
                        type === 'income'
                        ? refundableDebt
                        : availableBalance
                    )}
                  </strong>
                </span>
              )}
            </div>

            <select
              value={accountId}
              disabled={isSubmitting}
              onChange={(e) => handleAccountChange(e.target.value)}
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
              required
            >
              {selectableAccounts.length === 0 && (
                <option value="">No accounts found — add one first</option>
              )}
              {selectableAccounts.map((acc) => {
                const isCredit =
                  acc.type === 'credit_card' || acc.type === 'paylater';
                const avail = isCredit
                  ? Math.max(0, (acc.creditLimit || 0) - acc.balance)
                  : acc.balance;
                return (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} —{' '}
                    {isCredit
                      ? type === 'income'
                        ? `Used: ${formatIdr(acc.balance)}`
                        : `Avail: ${formatIdr(avail)}`
                      : formatIdr(acc.balance)}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Category Selector */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink flex items-center gap-1">
                <Tag className="w-3 h-3 text-ink-soft" />
                <span>Category</span>
                {categoryHint && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-accent/15 text-accent text-[10px] font-semibold">
                    {categoryHint === 'history' ? 'From history' : 'Auto suggestion'}
                  </span>
                )}
              </label>

              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(true)}
                className="flex items-center gap-0.5 text-xs font-medium text-ink hover:underline cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Manage</span>
              </button>
            </div>

            <select
              value={category}
              disabled={isSubmitting}
              onChange={(e) => {
                categoryTouchedRef.current = true;
                setCategoryHint('');
                setCategory(e.target.value);
              }}
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Date & Note Row (Side-by-side even on mobile) */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink flex items-center gap-1">
                <Calendar className="w-3 h-3 text-ink-soft" />
                <span>Date</span>
              </label>
              <input
                type="date"
                value={date}
                disabled={isSubmitting}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-ink flex items-center gap-1">
                <FileText className="w-3 h-3 text-ink-soft" />
                <span>Note</span>
              </label>
              <input
                type="text"
                value={notes}
                disabled={isSubmitting}
                onChange={(e) => setNotes(e.target.value)}
                onBlur={() => {
                  // Typed a merchant you used before? Reuse its category unless you picked one yourself.
                  if (categoryTouchedRef.current || editingTransaction) return;
                  const learned = learnedCategoryFor(notes, transactions, categoryOptions, type);
                  if (learned) {
                    if (learned !== category) {
                      setCategory(learned);
                      setCategoryHint('history');
                    }
                    return;
                  }
                  // No history yet: fall back to keywords ("laundry" -> Personal Care, "PLN" -> Bills).
                  const suggested = keywordCategoryFor(notes, categoryOptions, type);
                  if (suggested && suggested !== category) {
                    setCategory(suggested);
                    setCategoryHint('keyword');
                  }
                }}
                placeholder={
                  type === 'income'
                    ? 'Salary, bonus...'
                    : 'Lunch, coffee...'
                }
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none transition-colors disabled:opacity-60"
              />
            </div>
          </div>
        </form>

        {/* Compact Footer */}
        <div className="shrink-0 px-4 sm:px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3 border-t border-rule grid grid-cols-[auto_1fr] sm:flex sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="h-11 px-5 rounded-full text-sm font-semibold text-ink-soft bg-ink/5 hover:text-ink hover:bg-ink/10 transition-colors cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>

          <button
            type="submit"
            form="expense-modal-form"
            disabled={
              isSubmitting ||
              scanStatus === 'compressing' ||
              scanStatus === 'scanning' ||
              isInsufficientBalance ||
              isExceedingRefundableDebt
            }
            className={`h-11 px-6 rounded-full text-sm font-bold flex items-center justify-center gap-1.5 transition-all select-none ${
              isSubmitting || scanStatus === 'compressing' || scanStatus === 'scanning'
                ? 'bg-ink/10 text-ink-soft cursor-not-allowed opacity-60'
                : isInsufficientBalance || isExceedingRefundableDebt
                ? 'bg-expense/15 text-expense border border-rule cursor-not-allowed'
                : 'bg-ink hover:opacity-90 text-paper cursor-pointer'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>
                  {isInsufficientBalance
                    ? 'Insufficient Balance'
                    : isExceedingRefundableDebt
                    ? 'Exceeds Used Limit'
                    : editingTransaction
                    ? 'Save Changes'
                    : type === 'expense'
                    ? 'Save Expense'
                    : 'Save Income'}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Receipt Lightbox Overlay inside Modal */}
        {showReceiptPreviewModal && scanPreviewUrl && (
          <div
            onClick={() => setShowReceiptPreviewModal(false)}
            className="absolute inset-0 z-30 bg-black/85 flex flex-col items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setShowReceiptPreviewModal(false)}
              aria-label="Close receipt preview"
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-sheet hover:bg-sheet text-ink flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={scanPreviewUrl}
              alt="Scanned bill preview"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[75vh] max-w-full rounded-panel object-contain border border-white/15"
            />
          </div>
        )}

        {/* Full-screen in-app camera with live receipt frame + auto crop */}
        {isLiveCameraOpen && (
          <ReceiptCameraOverlay
            onCapture={handleLiveCameraCapture}
            onClose={() => {
              directScanRef.current = false;
              stopLiveCamera();
            }}
            onCancel={() => {
              const leaveForm = directScanRef.current;
              directScanRef.current = false;
              stopLiveCamera();
              if (leaveForm) handleClose();
            }}
            onUnavailable={() => {
              directScanRef.current = false;
            }}
            uploadInputId={uploadInputId}
            nativeCameraInputId={cameraInputId}
          />
        )}

        {/* Accessible sr-only file inputs outside <form> for reliable activation across Android, iOS & desktop */}
        <input
          id={cameraInputId}
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onClick={(e) => {
            e.currentTarget.value = '';
          }}
          onChange={handleFileInputChange}
          className="sr-only"
          tabIndex={-1}
          aria-label="Capture bill photo with camera"
        />
        <input
          id={uploadInputId}
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onClick={(e) => {
            e.currentTarget.value = '';
          }}
          onChange={handleFileInputChange}
          className="sr-only"
          tabIndex={-1}
          aria-label="Upload bill or payment screenshot"
        />
      </div>
    </div>
  );
};
