import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Download,
  Eraser,
  FilePlus2,
  FolderPlus,
  FolderOpen,
  ImagePlus,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Pencil,
  Redo2,
  RotateCcw,
  Save,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';

type WhiteboardTool = 'pen' | 'arrow' | 'rect' | 'circle' | 'text' | 'eraser';
type StrokeWidthPreset = 3 | 6 | 12;

interface Point {
  x: number;
  y: number;
}

interface DrawElement {
  id: string;
  tool: WhiteboardTool;
  color: string;
  width: number;
  points: Point[];
  text?: string;
  fontSize?: number;
}

interface BgImageLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SketchPage {
  id: string;
  title: string;
  folderId: string;
  updatedAt: number;
  elements: DrawElement[];
  bgDataUrl?: string | null;
  bgLayout?: BgImageLayout | null;
}

interface SketchFolder {
  id: string;
  name: string;
}

interface SketchNotebookStore {
  folders: SketchFolder[];
  pages: SketchPage[];
  activeFolderId: string;
  activePageId: string;
}

const NOTEBOOK_STORAGE_KEY = 'matrixel.whiteboard.notebooks.v1';

function createInitialStore(): SketchNotebookStore {
  const f1: SketchFolder = { id: 'fld-ideas', name: '💡 Ideen & Unterwegs' };
  const f2: SketchFolder = { id: 'fld-arch', name: '🛠️ Architektur & UI' };
  const p1: SketchPage = {
    id: 'pg-' + Date.now(),
    title: 'Blatt 1',
    folderId: f1.id,
    updatedAt: Date.now(),
    elements: [],
    bgDataUrl: null,
  };
  return { folders: [f1, f2], pages: [p1], activeFolderId: f1.id, activePageId: p1.id };
}

function loadNotebookStore(): SketchNotebookStore {
  try {
    const raw = window.localStorage.getItem(NOTEBOOK_STORAGE_KEY);
    if (!raw) return createInitialStore();
    const parsed = JSON.parse(raw) as SketchNotebookStore;
    if (!Array.isArray(parsed.folders) || parsed.folders.length === 0 || !Array.isArray(parsed.pages) || parsed.pages.length === 0) {
      return createInitialStore();
    }
    return parsed;
  } catch {
    return createInitialStore();
  }
}

const WHEEL_COLORS = [
  '#EF4444', '#F97316', '#F59E0B', '#EAB308',
  '#84CC16', '#22C55E', '#10B981', '#14B8A6',
  '#06B6D4', '#0EA5E9', '#3B82F6', '#6366F1',
  '#8B5CF6', '#A855F7', '#EC4899', '#F43F5E',
];

const QUICK_COLORS = ['#EF4444', '#22C55E', '#2563EB', '#F59E0B', '#9333EA', '#0F172A'];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeDonutSector(cx: number, cy: number, rOuter: number, rInner: number, startAngle: number, endAngle: number) {
  const p1 = polarToCartesian(cx, cy, rOuter, endAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p3 = polarToCartesian(cx, cy, rInner, startAngle);
  const p4 = polarToCartesian(cx, cy, rInner, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return ['M', p1.x, p1.y, 'A', rOuter, rOuter, 0, largeArc, 0, p2.x, p2.y, 'L', p3.x, p3.y, 'A', rInner, rInner, 0, largeArc, 1, p4.x, p4.y, 'Z'].join(' ');
}

export interface WorkbenchWhiteboardStageProps {
  onSendToChatReady?: () => void;
}

export const WorkbenchWhiteboardStage: React.FC<WorkbenchWhiteboardStageProps> = ({ onSendToChatReady }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [store, setStore] = useState<SketchNotebookStore>(() => loadNotebookStore());
  const activePage = store.pages.find((p) => p.id === store.activePageId) || store.pages[0];
  const folderPages = store.pages.filter((p) => p.folderId === store.activeFolderId);

  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState<string>('#EF4444');
  const [strokeWidth, setStrokeWidth] = useState<StrokeWidthPreset>(6);
  const [elements, setElements] = useState<DrawElement[]>(() => activePage?.elements || []);
  const [redoStack, setRedoStack] = useState<DrawElement[][]>([]);
  const [activeDraft, setActiveDraft] = useState<DrawElement | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [bgDataUrl, setBgDataUrl] = useState<string | null>(() => activePage?.bgDataUrl || null);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [sentFeedback, setSentFeedback] = useState<boolean>(false);
  const [savedBadge, setSavedBadge] = useState<boolean>(false);
  const [folderMenuOpen, setFolderMenuOpen] = useState<boolean>(false);
  const [renamingTitle, setRenamingTitle] = useState<boolean>(false);
  const [titleDraft, setTitleDraft] = useState<string>('');
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [isToolbarCollapsed, setIsToolbarCollapsed] = useState<boolean>(false);
  const [isTopHeaderCollapsed, setIsTopHeaderCollapsed] = useState<boolean>(false);

  useEffect(() => {
    const onZenMode = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean } | undefined>).detail;
      if (detail?.active === false) {
        setIsToolbarCollapsed(false);
        setIsTopHeaderCollapsed(false);
      } else if (detail?.active === true) {
        setIsTopHeaderCollapsed(true);
      }
    };
    const onToggleHeader = (ev: Event) => {
      const detail = (ev as CustomEvent<{ collapsed?: boolean } | undefined>).detail;
      if (typeof detail?.collapsed === 'boolean') {
        setIsTopHeaderCollapsed(detail.collapsed);
      }
    };
    window.addEventListener('matrixel:whiteboard-zen-mode', onZenMode);
    window.addEventListener('matrixel:toggle-top-header', onToggleHeader);
    return () => {
      window.removeEventListener('matrixel:whiteboard-zen-mode', onZenMode);
      window.removeEventListener('matrixel:toggle-top-header', onToggleHeader);
    };
  }, []);

  const [bgLayout, setBgLayout] = useState<BgImageLayout | null>(() => activePage?.bgLayout || null);
  const bgLayoutRef = useRef<BgImageLayout | null>(activePage?.bgLayout || null);
  useEffect(() => {
    bgLayoutRef.current = bgLayout;
  }, [bgLayout]);

  const computeProportionalBgLayout = useCallback((natW: number, natH: number): BgImageLayout => {
    const boxRect = containerRef.current?.getBoundingClientRect();
    const availW = boxRect && boxRect.width > 120 ? boxRect.width - 80 : 1100;
    const availH = boxRect && boxRect.height > 120 ? boxRect.height - 120 : 720;
    const maxW = Math.min(1100, Math.max(320, availW));
    const maxH = Math.min(720, Math.max(240, availH));
    const scale = Math.min(1, maxW / Math.max(1, natW), maxH / Math.max(1, natH));
    const drawW = Math.round(natW * scale);
    const drawH = Math.round(natH * scale);
    const offsetX = boxRect && boxRect.width > drawW ? Math.max(40, Math.round((boxRect.width - drawW) / 2)) : 40;
    const offsetY = boxRect && boxRect.height > drawH ? Math.max(64, Math.round((boxRect.height - drawH) / 2)) : 64;
    return { x: offsetX, y: offsetY, width: drawW, height: drawH };
  }, []);

  const [wheelPos, setWheelPos] = useState<{ x: number; y: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [textPromptPos, setTextPromptPos] = useState<{ x: number; y: number; canvasX: number; canvasY: number; editingId?: string } | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [textFontSize, setTextFontSize] = useState<number>(24);
  const textDragRef = useRef<{ startClientX: number; startClientY: number; origX: number; origY: number; origCanvasX: number; origCanvasY: number } | null>(null);

  // Hintergrundbild aus DataURL wiederherstellen beim Blattwechsel
  useEffect(() => {
    if (!bgDataUrl) {
      setBgImage(null);
      setBgLayout(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      if (!bgLayoutRef.current) {
        const computed = computeProportionalBgLayout(img.naturalWidth || img.width, img.naturalHeight || img.height);
        bgLayoutRef.current = computed;
        setBgLayout(computed);
      }
      setBgImage(img);
    };
    img.src = bgDataUrl;
    return () => {
      cancelled = true;
    };
  }, [bgDataUrl, computeProportionalBgLayout]);

  // Automatisches Mitspeichern in der aktiven Mappe
  const persistToStore = useCallback(
    (nextElements: DrawElement[], nextBgUrl: string | null, nextBgLayout: BgImageLayout | null, explicitToast = false) => {
      setStore((prev) => {
        const updatedPages = prev.pages.map((p) =>
          p.id === prev.activePageId
            ? { ...p, elements: nextElements, bgDataUrl: nextBgUrl, bgLayout: nextBgLayout, updatedAt: Date.now() }
            : p
        );
        const nextStore = { ...prev, pages: updatedPages };
        try {
          window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(nextStore));
        } catch {}
        return nextStore;
      });
      if (explicitToast) {
        setSavedBadge(true);
        window.setTimeout(() => setSavedBadge(false), 1600);
      }
    },
    []
  );

  useEffect(() => {
    const tmr = window.setTimeout(() => persistToStore(elements, bgDataUrl, bgLayout, false), 350);
    return () => window.clearTimeout(tmr);
  }, [elements, bgDataUrl, bgLayout, persistToStore]);

  const switchPage = (pageId: string) => {
    persistToStore(elements, bgDataUrl, bgLayout, false);
    setStore((prev) => {
      const target = prev.pages.find((p) => p.id === pageId);
      if (!target) return prev;
      const nextLayout = target.bgLayout || null;
      bgLayoutRef.current = nextLayout;
      setBgLayout(nextLayout);
      setElements(target.elements || []);
      setBgDataUrl(target.bgDataUrl || null);
      setRedoStack([]);
      const next = { ...prev, activePageId: target.id, activeFolderId: target.folderId };
      try { window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const switchFolder = (folderId: string) => {
    persistToStore(elements, bgDataUrl, bgLayout, false);
    setStore((prev) => {
      let pagesInFolder = prev.pages.filter((p) => p.folderId === folderId);
      let nextPages = prev.pages;
      if (pagesInFolder.length === 0) {
        const fresh: SketchPage = { id: 'pg-' + Date.now(), title: 'Blatt 1', folderId, updatedAt: Date.now(), elements: [], bgDataUrl: null, bgLayout: null };
        nextPages = [...prev.pages, fresh];
        pagesInFolder = [fresh];
      }
      const target = pagesInFolder[pagesInFolder.length - 1];
      const nextLayout = target.bgLayout || null;
      bgLayoutRef.current = nextLayout;
      setBgLayout(nextLayout);
      setElements(target.elements || []);
      setBgDataUrl(target.bgDataUrl || null);
      setRedoStack([]);
      const next = { ...prev, pages: nextPages, activeFolderId: folderId, activePageId: target.id };
      try { window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const handleCreateNewPage = () => {
    persistToStore(elements, bgDataUrl, bgLayout, false);
    const count = store.pages.filter((p) => p.folderId === store.activeFolderId).length + 1;
    const fresh: SketchPage = {
      id: 'pg-' + Date.now(),
      title: `Blatt ${count}`,
      folderId: store.activeFolderId,
      updatedAt: Date.now(),
      elements: [],
      bgDataUrl: null,
      bgLayout: null,
    };
    bgLayoutRef.current = null;
    setBgLayout(null);
    setElements([]);
    setBgDataUrl(null);
    setRedoStack([]);
    setStore((prev) => {
      const next = { ...prev, pages: [...prev.pages, fresh], activePageId: fresh.id };
      try { window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const handleCreateFolder = () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    const fId = 'fld-' + Date.now();
    const freshPage: SketchPage = { id: 'pg-' + (Date.now() + 1), title: 'Blatt 1', folderId: fId, updatedAt: Date.now(), elements: [], bgDataUrl: null, bgLayout: null };
    setNewFolderName('');
    bgLayoutRef.current = null;
    setBgLayout(null);
    setElements([]);
    setBgDataUrl(null);
    setRedoStack([]);
    setStore((prev) => {
      const next = {
        folders: [...prev.folders, { id: fId, name: `📁 ${clean}` }],
        pages: [...prev.pages, freshPage],
        activeFolderId: fId,
        activePageId: freshPage.id,
      };
      try { window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const handleDeleteCurrentPage = () => {
    if (store.pages.length <= 1) {
      bgLayoutRef.current = null;
      setBgLayout(null);
      setElements([]);
      setBgDataUrl(null);
      setRedoStack([]);
      return;
    }
    setStore((prev) => {
      const remaining = prev.pages.filter((p) => p.id !== prev.activePageId);
      const inSameFolder = remaining.filter((p) => p.folderId === prev.activeFolderId);
      const fallback = inSameFolder[inSameFolder.length - 1] || remaining[remaining.length - 1];
      const nextLayout = fallback.bgLayout || null;
      bgLayoutRef.current = nextLayout;
      setBgLayout(nextLayout);
      setElements(fallback.elements || []);
      setBgDataUrl(fallback.bgDataUrl || null);
      setRedoStack([]);
      const next = { ...prev, pages: remaining, activeFolderId: fallback.folderId, activePageId: fallback.id };
      try { window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const loadImageFromBlob = useCallback((blob: Blob) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        // Kompakt als JPEG DataURL skalieren (max 1600px), damit Dutzende Skizzenblätter leicht im Speicher Platz finden
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const oc = document.createElement('canvas');
        oc.width = Math.round(img.width * scale);
        oc.height = Math.round(img.height * scale);
        const octx = oc.getContext('2d');
        const freshLayout = computeProportionalBgLayout(oc.width, oc.height);
        bgLayoutRef.current = freshLayout;
        setBgLayout(freshLayout);
        if (octx) {
          octx.fillStyle = '#FFFFFF';
          octx.fillRect(0, 0, oc.width, oc.height);
          octx.drawImage(img, 0, 0, oc.width, oc.height);
          setBgDataUrl(oc.toDataURL('image/jpeg', 0.86));
        } else {
          setBgDataUrl(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(blob);
  }, [computeProportionalBgLayout]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            e.preventDefault();
            loadImageFromBlob(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    const onExternalLoadFile = (ev: Event) => {
      const f = (ev as CustomEvent<{ file?: File | Blob }>).detail?.file;
      if (f) loadImageFromBlob(f);
    };
    window.addEventListener('matrixel:whiteboard-load-file', onExternalLoadFile);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('matrixel:whiteboard-load-file', onExternalLoadFile);
    };
  }, [loadImageFromBlob]);

  const drawSingleElement = (ctx: CanvasRenderingContext2D, el: DrawElement) => {
    if (el.points.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (el.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = el.width * 3.2;
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i].x, el.points[i].y);
      if (el.points.length === 1) ctx.arc(el.points[0].x, el.points[0].y, (el.width * 3.2) / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = el.color;
    ctx.fillStyle = el.color;
    ctx.lineWidth = el.width;
    if (el.tool === 'pen') {
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i].x, el.points[i].y);
      if (el.points.length === 1) ctx.arc(el.points[0].x, el.points[0].y, el.width / 2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (el.tool === 'arrow' && el.points.length >= 2) {
      const p0 = el.points[0];
      const p1 = el.points[el.points.length - 1];
      const headLen = Math.max(14, el.width * 3.2);
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p1.x - headLen * Math.cos(angle - Math.PI / 6), p1.y - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(p1.x - headLen * Math.cos(angle + Math.PI / 6), p1.y - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    } else if (el.tool === 'rect' && el.points.length >= 2) {
      const p0 = el.points[0];
      const p1 = el.points[el.points.length - 1];
      ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
    } else if (el.tool === 'circle' && el.points.length >= 2) {
      const p0 = el.points[0];
      const p1 = el.points[el.points.length - 1];
      ctx.beginPath();
      ctx.ellipse((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, Math.max(2, Math.abs(p1.x - p0.x) / 2), Math.max(2, Math.abs(p1.y - p0.y) / 2), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (el.tool === 'text' && el.text) {
      const fontSize = el.fontSize || Math.max(16, el.width * 3.4);
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      const metrics = ctx.measureText(el.text);
      const pad = 6;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(el.points[0].x - pad, el.points[0].y - fontSize, metrics.width + pad * 2, fontSize + pad * 1.4);
      ctx.fillStyle = el.color;
      ctx.fillText(el.text, el.points[0].x, el.points[0].y);
    }
    ctx.restore();
  };

  const renderBoard = useCallback((forExport = false) => {
    const canvas = canvasRef.current;
    const box = containerRef.current;
    if (!canvas || !box) return;
    const rect = box.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width) || box.clientWidth || 1200);
    const h = Math.max(1, Math.round(rect.height) || box.clientHeight || 800);
    if (forExport) {
      let maxContentX = w;
      let maxContentY = h;
      for (const el of elements) {
        for (const pt of el.points) {
          if (pt.x + 48 > maxContentX) maxContentX = Math.ceil(pt.x + 48);
          if (pt.y + 48 > maxContentY) maxContentY = Math.ceil(pt.y + 48);
        }
      }
      const bgl = bgLayout || bgLayoutRef.current;
      if (bgImage && bgl) {
        if (bgl.x + bgl.width + 32 > maxContentX) maxContentX = Math.ceil(bgl.x + bgl.width + 32);
        if (bgl.y + bgl.height + 32 > maxContentY) maxContentY = Math.ceil(bgl.y + bgl.height + 32);
      }
      if (canvas.width !== maxContentX || canvas.height !== maxContentY) {
        canvas.width = maxContentX;
        canvas.height = maxContentY;
      }
    } else if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Leinwand komplett transparent leeren
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 2. Zuerst alle Nutzer-Elemente & Radierer-Striche (destination-out) zeichnen
    for (const el of elements) drawSingleElement(ctx, el);
    if (activeDraft) drawSingleElement(ctx, activeDraft);

    // 3. Hintergrundbild (proportional & koordinaten-fest!), Punktraster und weißes Papier per destination-over DAHINTER legen
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    if (bgImage) {
      const natW = bgImage.naturalWidth || bgImage.width || 1;
      const natH = bgImage.naturalHeight || bgImage.height || 1;
      const layout = bgLayout || bgLayoutRef.current || (() => {
        const scale = Math.min(1, 1100 / natW, 720 / natH);
        return {
          x: 40,
          y: 64,
          width: Math.round(natW * scale),
          height: Math.round(natH * scale),
        };
      })();
      ctx.drawImage(bgImage, layout.x, layout.y, layout.width, layout.height);
    }
    if (showGrid && !forExport) {
      ctx.fillStyle = '#CBD5E1';
      for (let gx = 24; gx < canvas.width; gx += 24) {
        for (let gy = 24; gy < canvas.height; gy += 24) ctx.fillRect(gx, gy, 1.5, 1.5);
      }
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }, [elements, activeDraft, bgImage, bgLayout, showGrid]);

  useEffect(() => { renderBoard(false); }, [renderBoard]);

  // 1:1 Pixel-Synchronisation via ResizeObserver (verhindert jegliche CSS-Streckung beim Ein-/Ausblenden von Menüs & Seitenleisten)
  useEffect(() => {
    const box = containerRef.current;
    if (!box) return;
    const syncCanvasSize = () => renderBoard(false);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        syncCanvasSize();
      });
      ro.observe(box);
    }
    window.addEventListener('resize', syncCanvasSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
    };
  }, [renderBoard]);

  const getCanvasPoint = (clientX: number, clientY: number): Point => {
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect();
    if (!canvas || !rect || rect.width === 0 || rect.height === 0) {
      return { x: clientX, y: clientY };
    }
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const openColorWheelAt = (clientX: number, clientY: number) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const margin = 122;
    setWheelPos({
      x: Math.max(margin, Math.min(box.width - margin, clientX - box.left)),
      y: Math.max(margin, Math.min(box.height - margin, clientY - box.top)),
    });
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (folderMenuOpen) setFolderMenuOpen(false);
    if (wheelPos) { setWheelPos(null); return; }
    if (e.button === 2 || e.buttons === 2 || e.buttons === 32) {
      e.preventDefault();
      openColorWheelAt(e.clientX, e.clientY);
      return;
    }
    const pt = getCanvasPoint(e.clientX, e.clientY);
    if (e.pointerType === 'pen' || e.pointerType === 'touch') {
      const sx = e.clientX; const sy = e.clientY;
      clearLongPress();
      longPressTimerRef.current = window.setTimeout(() => { setActiveDraft(null); openColorWheelAt(sx, sy); }, 420);
    }
    if (tool === 'text') {
      const box = containerRef.current?.getBoundingClientRect();
      if (!box) return;
      if (textPromptPos && textDraft.trim()) {
        commitTextOverlay();
        return;
      }
      const hitIdx = [...elements].reverse().findIndex((el) => {
        if (el.tool !== 'text' || !el.text || !el.points[0]) return false;
        const fs = el.fontSize || Math.max(16, el.width * 3.4);
        const approxW = Math.max(60, el.text.length * fs * 0.62) + 20;
        const px = el.points[0].x;
        const py = el.points[0].y;
        return pt.x >= px - 10 && pt.x <= px + approxW && pt.y >= py - fs - 10 && pt.y <= py + 14;
      });
      if (hitIdx !== -1) {
        const realIdx = elements.length - 1 - hitIdx;
        const hitEl = elements[realIdx];
        const fs = hitEl.fontSize || Math.max(16, hitEl.width * 3.4);
        setElements((prev) => prev.filter((_, i) => i !== realIdx));
        setColor(hitEl.color);
        setTextFontSize(fs);
        setTextDraft(hitEl.text || '');
        setTextPromptPos({
          x: Math.max(12, Math.min(box.width - 240, hitEl.points[0].x)),
          y: Math.max(54, Math.min(box.height - 70, hitEl.points[0].y - fs)),
          canvasX: hitEl.points[0].x,
          canvasY: hitEl.points[0].y,
          editingId: hitEl.id,
        });
        return;
      }
      const clampX = Math.max(12, Math.min(box.width - 250, e.clientX - box.left));
      const clampY = Math.max(54, Math.min(box.height - 70, e.clientY - box.top));
      setTextPromptPos({ x: clampX, y: clampY, canvasX: pt.x, canvasY: pt.y });
      setTextDraft('');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveDraft({ id: `el-${Date.now()}`, tool, color, width: strokeWidth, points: [pt] });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeDraft) return;
    const pt = getCanvasPoint(e.clientX, e.clientY);
    if (Math.hypot(pt.x - activeDraft.points[0].x, pt.y - activeDraft.points[0].y) > 8) clearLongPress();
    setActiveDraft((prev) => {
      if (!prev) return null;
      return prev.tool === 'pen' || prev.tool === 'eraser' ? { ...prev, points: [...prev.points, pt] } : { ...prev, points: [prev.points[0], pt] };
    });
  };

  const handlePointerUp = () => {
    clearLongPress();
    if (!activeDraft) return;
    setElements((prev) => [...prev, activeDraft]);
    setRedoStack([]);
    setActiveDraft(null);
  };

  const buildFullExportCanvas = (): HTMLCanvasElement | null => {
    const box = containerRef.current;
    const liveCanvas = canvasRef.current;
    if (!box || !liveCanvas) return null;
    const rect = box.getBoundingClientRect();
    const baseW = Math.max(liveCanvas.width, Math.round(rect.width) || box.clientWidth || 1200);
    const baseH = Math.max(liveCanvas.height, Math.round(rect.height) || box.clientHeight || 800);

    let maxContentX = baseW;
    let maxContentY = baseH;

    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d');

    for (const el of elements) {
      for (const pt of el.points) {
        if (pt.x + 56 > maxContentX) maxContentX = Math.ceil(pt.x + 56);
        if (pt.y + 56 > maxContentY) maxContentY = Math.ceil(pt.y + 56);
      }
      if (el.tool === 'text' && el.text && el.points[0]) {
        const fs = el.fontSize || Math.max(16, el.width * 3.4);
        let tw = el.text.length * fs * 0.65;
        if (mctx) {
          mctx.font = `700 ${fs}px system-ui, -apple-system, sans-serif`;
          tw = mctx.measureText(el.text).width;
        }
        if (el.points[0].x + tw + 48 > maxContentX) maxContentX = Math.ceil(el.points[0].x + tw + 48);
        if (el.points[0].y + fs + 36 > maxContentY) maxContentY = Math.ceil(el.points[0].y + fs + 36);
      }
    }

    const bgl = bgLayout || bgLayoutRef.current;
    if (bgImage) {
      const natW = bgImage.naturalWidth || bgImage.width || 1;
      const natH = bgImage.naturalHeight || bgImage.height || 1;
      const layout = bgl || (() => {
        const scale = Math.min(1, 1100 / natW, 720 / natH);
        return { x: 40, y: 64, width: Math.round(natW * scale), height: Math.round(natH * scale) };
      })();
      if (layout.x + layout.width + 40 > maxContentX) maxContentX = Math.ceil(layout.x + layout.width + 40);
      if (layout.y + layout.height + 40 > maxContentY) maxContentY = Math.ceil(layout.y + layout.height + 40);
    }

    const expCanvas = document.createElement('canvas');
    expCanvas.width = maxContentX;
    expCanvas.height = maxContentY;
    const ctx = expCanvas.getContext('2d');
    if (!ctx) return null;

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, expCanvas.width, expCanvas.height);
    for (const el of elements) drawSingleElement(ctx, el);
    if (activeDraft) drawSingleElement(ctx, activeDraft);

    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    if (bgImage) {
      const natW = bgImage.naturalWidth || bgImage.width || 1;
      const natH = bgImage.naturalHeight || bgImage.height || 1;
      const layout = bgl || (() => {
        const scale = Math.min(1, 1100 / natW, 720 / natH);
        return { x: 40, y: 64, width: Math.round(natW * scale), height: Math.round(natH * scale) };
      })();
      ctx.drawImage(bgImage, layout.x, layout.y, layout.width, layout.height);
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, expCanvas.width, expCanvas.height);
    ctx.restore();
    return expCanvas;
  };

  const handleSendBoardToChat = () => {
    const expCanvas = buildFullExportCanvas();
    if (!expCanvas) return;
    expCanvas.toBlob((blob) => {
      if (!blob) return;
      const slug = (activePage?.title || 'skizze').toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-');
      const file = new File([blob], `${slug}-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`, { type: 'image/png' });
      window.dispatchEvent(new CustomEvent('matrixel:composer-attach-file', { detail: { file } }));
      setSentFeedback(true);
      window.setTimeout(() => setSentFeedback(false), 2200);
      onSendToChatReady?.();
    }, 'image/png');
  };

  const handleDownloadPng = () => {
    const expCanvas = buildFullExportCanvas();
    if (!expCanvas) return;
    const url = expCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activePage?.title || 'Skizze').replace(/\s+/g, '_')}.png`;
    a.click();
  };

  const commitTextOverlay = () => {
    if (textPromptPos && textDraft.trim()) {
      setElements((prev) => [
        ...prev,
        {
          id: textPromptPos.editingId || `txt-${Date.now()}`,
          tool: 'text',
          color,
          width: strokeWidth,
          fontSize: textFontSize,
          points: [{ x: textPromptPos.canvasX, y: textPromptPos.canvasY }],
          text: textDraft.trim(),
        },
      ]);
      setRedoStack([]);
    }
    setTextPromptPos(null);
    setTextDraft('');
  };

  const toolItems: Array<{ id: WhiteboardTool; label: string; icon: React.ReactNode }> = [
    { id: 'pen', label: 'Stift', icon: <Pencil className="w-4 h-4" /> },
    { id: 'arrow', label: 'Pfeil', icon: <ArrowUpRight className="w-4 h-4" /> },
    { id: 'rect', label: 'Rahmen', icon: <Square className="w-4 h-4" /> },
    { id: 'circle', label: 'Kreis', icon: <Circle className="w-4 h-4" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-4 h-4" /> },
    { id: 'eraser', label: 'Radierer', icon: <Eraser className="w-4 h-4" /> },
  ];

  const activeFolderObj = store.folders.find((f) => f.id === store.activeFolderId) || store.folders[0];

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer?.files?.[0];
        if (f && f.type.startsWith('image/')) loadImageFromBlob(f);
      }}
      onContextMenu={(e) => { e.preventDefault(); openColorWheelAt(e.clientX, e.clientY); }}
      className="absolute inset-0 z-10 bg-white overflow-hidden select-none"
    >
      {isToolbarCollapsed ? (
        <div
          style={
            Capacitor.isNativePlatform()
              ? { top: 'max(2.35rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))' }
              : { top: 'max(0.75rem, calc(env(safe-area-inset-top, 0px) + 0.5rem))' }
          }
          className={`absolute ${
            Capacitor.isNativePlatform() ? 'top-9' : 'top-9 sm:top-3'
          } left-3 z-20 flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#151E2E]/90 backdrop-blur-md border border-white/15 shadow-lg text-white`}
        >
          <button
            type="button"
            onClick={() => setTool('pen')}
            title="Stift"
            className={`p-1.5 rounded-full transition ${
              tool === 'pen' ? 'bg-white text-slate-900 shadow-sm' : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setTool('eraser')}
            title="Radierer"
            className={`p-1.5 rounded-full transition ${
              tool === 'eraser' ? 'bg-white text-slate-900 shadow-sm' : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              setElements((prev) => {
                if (!prev.length) return prev;
                setRedoStack((r) => [[prev[prev.length - 1]], ...r]);
                return prev.slice(0, -1);
              })
            }
            disabled={elements.length === 0}
            title="Rückgängig"
            className="p-1.5 rounded-full text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-35 transition"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <div className="h-3.5 w-px bg-white/15 mx-0.5" />
          <button
            type="button"
            onClick={() => {
              setIsToolbarCollapsed(false);
              window.dispatchEvent(new CustomEvent('matrixel:toggle-top-header', { detail: { collapsed: false } }));
              window.dispatchEvent(new CustomEvent('matrixel:whiteboard-zen-mode', { detail: { active: false } }));
            }}
            title="Menüs & Werkzeuge wieder einblenden"
            className="flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold text-white/90 hover:text-white hover:bg-white/15 transition"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span>Menüs einblenden</span>
          </button>
        </div>
      ) : (
      /* Obere schwebende Leiste: Links Mappen & Werkzeuge · Rechts Speichern, PNG & In den Chat */
      <div
        style={
          isTopHeaderCollapsed && Capacitor.isNativePlatform()
            ? { top: 'max(2.35rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))' }
            : undefined
        }
        className={`absolute ${
          isTopHeaderCollapsed && Capacitor.isNativePlatform() ? 'top-9' : 'top-3'
        } left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none`}
      >
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-lg px-2.5 py-1.5 text-slate-800 relative">
          {/* 📁 Mappen- & Blätter-Sammlung */}
          <button
            type="button"
            onClick={() => setFolderMenuOpen((v) => !v)}
            title="Ideen-Mappen & gespeicherte Skizzenblätter öffnen"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/80 px-2.5 py-1.5 text-xs font-bold text-amber-900 transition"
          >
            <FolderOpen className="w-4 h-4 text-amber-600" />
            <span className="max-w-[140px] truncate">{activeFolderObj?.name} · {activePage?.title}</span>
            <span className="text-[10px] opacity-70">({folderPages.length})</span>
          </button>

          <button
            type="button"
            onClick={handleCreateNewPage}
            title="Neues leeres Skizzenblatt in dieser Mappe anlegen"
            className="p-1.5 rounded-xl text-slate-700 hover:bg-slate-100"
          >
            <FilePlus2 className="w-4 h-4 text-emerald-600" />
          </button>

          {/* Aufklappbares Skizzenmappen-Menü */}
          {folderMenuOpen && (
            <div className="absolute top-12 left-0 z-50 w-80 rounded-2xl bg-white border border-slate-200 shadow-2xl p-3 space-y-2.5 text-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">📁 Meine Skizzen-Mappen</span>
                <button type="button" onClick={() => setFolderMenuOpen(false)} className="text-xs text-slate-400 hover:text-slate-700 font-bold px-1">✕</button>
              </div>
              <div className="flex flex-wrap gap-1">
                {store.folders.map((fld) => (
                  <button
                    key={fld.id}
                    type="button"
                    onClick={() => switchFolder(fld.id)}
                    className={`rounded-xl px-2.5 py-1 text-xs font-semibold border transition ${
                      fld.id === store.activeFolderId ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {fld.name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateFolder()}
                  placeholder="Neue Mappe anlegen…"
                  className="flex-1 rounded-xl border border-slate-200 px-2.5 py-1 text-xs outline-none focus:border-blue-500"
                />
                <button type="button" onClick={handleCreateFolder} className="rounded-xl bg-slate-800 text-white px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1">
                  <FolderPlus className="w-3.5 h-3.5" /> Neu
                </button>
              </div>
              <div className="border-t border-slate-100 pt-2 space-y-1 max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 px-1">
                  <span>Blätter in „{activeFolderObj?.name}“</span>
                  <button type="button" onClick={handleCreateNewPage} className="text-emerald-600 hover:underline font-bold">+ Neues Blatt</button>
                </div>
                {folderPages.map((pg) => (
                  <div
                    key={pg.id}
                    onClick={() => { switchPage(pg.id); setFolderMenuOpen(false); }}
                    className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs cursor-pointer transition ${
                      pg.id === store.activePageId ? 'bg-blue-50 text-blue-900 font-bold border border-blue-200' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="truncate">{pg.title} <span className="text-[10px] opacity-60">({pg.elements.length} Striche{pg.bgDataUrl ? ' + Bild' : ''})</span></span>
                    {pg.id === store.activePageId && (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => { setTitleDraft(pg.title); setRenamingTitle(true); }}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100"
                        >
                          Name
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteCurrentPage}
                          className="p-1 rounded text-rose-600 hover:bg-rose-50"
                          title="Blatt löschen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {renamingTitle && (
                  <div className="flex items-center gap-1 pt-1">
                    <input
                      autoFocus
                      type="text"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && titleDraft.trim()) {
                          setStore((prev) => {
                            const next = { ...prev, pages: prev.pages.map((p) => p.id === prev.activePageId ? { ...p, title: titleDraft.trim() } : p) };
                            try { window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(next)); } catch {}
                            return next;
                          });
                          setRenamingTitle(false);
                        }
                      }}
                      className="flex-1 rounded-lg border border-blue-400 px-2 py-1 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (titleDraft.trim()) {
                          setStore((prev) => {
                            const next = { ...prev, pages: prev.pages.map((p) => p.id === prev.activePageId ? { ...p, title: titleDraft.trim() } : p) };
                            try { window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(next)); } catch {}
                            return next;
                          });
                        }
                        setRenamingTitle(false);
                      }}
                      className="rounded-lg bg-blue-600 text-white px-2 py-1 text-xs font-bold"
                    >
                      OK
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="h-5 w-px bg-slate-200 mx-0.5" />

          {toolItems.map((tItem) => (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTool(tItem.id)}
              title={tItem.label}
              className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
                tool === tItem.id ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] shadow-sm' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {tItem.icon}
              <span className="hidden 2xl:inline">{tItem.label}</span>
            </button>
          ))}

          <div className="h-5 w-px bg-slate-200 mx-0.5" />

          <div className="flex items-center gap-1" title="Rechtsklick oder Stift-Halten öffnet das 360°-Profi-Farbrad!">
            {QUICK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => { setColor(c); if (tool === 'eraser') setTool('pen'); }}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border transition-transform ${
                  color === c && tool !== 'eraser' ? 'scale-125 ring-2 ring-offset-1 ring-slate-900 border-white' : 'border-black/15 hover:scale-110'
                }`}
              />
            ))}
          </div>

          <div className="h-5 w-px bg-slate-200 mx-0.5" />

          <button type="button" onClick={() => setElements((prev) => { if (!prev.length) return prev; setRedoStack((r) => [[prev[prev.length - 1]], ...r]); return prev.slice(0, -1); })} disabled={elements.length === 0} title="Rückgängig" className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-35">
            <Undo2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setRedoStack((prev) => { if (!prev.length) return prev; const [f, ...rest] = prev; setElements((e) => [...e, ...f]); return rest; })} disabled={redoStack.length === 0} title="Wiederherstellen" className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-35">
            <Redo2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => { bgLayoutRef.current = null; setBgLayout(null); setElements([]); setBgDataUrl(null); setRedoStack([]); }} title="Aktuelles Blatt leeren" className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50">
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Rechts: Bild laden, Speichern (Mappe + PNG) & In den Chat */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) loadImageFromBlob(f); e.currentTarget.value = ''; }} />
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('matrixel:capture-view-to-whiteboard'))}
            title="Aktuelle Matrixel-Ansicht als Screenshot direkt aufs Skizzenbrett holen (Etappe 1B)"
            className="inline-flex items-center gap-1 rounded-2xl bg-white/95 border border-slate-200 shadow px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <span>📸 Ansicht</span>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('matrixel:toggle-ui-inspector'))}
            title="Bauteil antippen & zugehörige .tsx-Quelldatei + Screenshot holen (Etappe 3D)"
            className="inline-flex items-center gap-1 rounded-2xl bg-white/95 border border-slate-200 shadow px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <span>🎯 .tsx</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Screenshot oder Bild laden (oder einfach Strg+V drücken)"
            className="inline-flex items-center gap-1 rounded-2xl bg-white/95 border border-slate-200 shadow px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <ImagePlus className="w-4 h-4 text-blue-600" />
            <span className="hidden xl:inline">Bild (Strg+V)</span>
          </button>

          <button
            type="button"
            onClick={() => persistToStore(elements, bgDataUrl, bgLayout, true)}
            title="Skizze in aktiver Mappe sichern (speichert auch automatisch mit!)"
            className="inline-flex items-center gap-1 rounded-2xl bg-white/95 border border-slate-200 shadow px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            {savedBadge ? <Check className="w-4 h-4 text-emerald-600" /> : <Save className="w-4 h-4 text-amber-600" />}
            <span>{savedBadge ? 'Gesichert!' : 'Mappe sichern'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPng}
            title="Skizze als PNG-Bilddatei herunterladen"
            className="inline-flex items-center gap-1 rounded-2xl bg-white/95 border border-slate-200 shadow px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Download className="w-4 h-4 text-slate-700" />
            <span>PNG</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            className="rounded-2xl bg-white/95 border border-slate-200 shadow px-2 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            title="Punktraster ein/aus"
          >
            {showGrid ? '⠿' : '⬜'}
          </button>

          <button
            type="button"
            onClick={handleSendBoardToChat}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--lumina-accent)] hover:brightness-110 text-[var(--lumina-accent-fg)] shadow-lg px-3.5 py-2 text-xs font-bold transition"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>{sentFeedback ? '✅ Im Chat!' : '💬 In den Chat'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsToolbarCollapsed(true);
              window.dispatchEvent(new CustomEvent('matrixel:toggle-top-header', { detail: { collapsed: true } }));
              window.dispatchEvent(new CustomEvent('matrixel:whiteboard-zen-mode', { detail: { active: true } }));
            }}
            title="Freies Zeichenblatt (alle Seitenleisten, Kopfzeile & Werkzeuge mit 1 Klick ausblenden)"
            className="inline-flex items-center gap-1 rounded-2xl bg-white/95 border border-slate-200 shadow px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition"
          >
            <Maximize2 className="w-4 h-4 text-slate-700" />
            <span className="hidden xl:inline">Freies Blatt</span>
          </button>
        </div>
      </div>
      )}

      {elements.length === 0 && !bgImage && (
        <div className="pointer-events-none absolute bottom-4 left-4 z-10 rounded-xl bg-slate-900/5 px-3 py-1.5 text-[11px] font-medium text-slate-500">
          ✏️ <b>{activeFolderObj?.name} → {activePage?.title}</b> · Screenshot mit <b>Strg+V</b> · <b>Rechtsklick / Stift-Halten</b> = 360°-Farbrad 🎨
        </div>
      )}

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: 'none' }}
        className="w-full h-full cursor-crosshair block"
      />

      {textPromptPos && (
        <div
          style={{ left: textPromptPos.x, top: textPromptPos.y }}
          className="absolute z-30 flex flex-col gap-1.5 rounded-2xl bg-white/98 backdrop-blur-md shadow-2xl border-2 border-[var(--lumina-accent)] p-2"
        >
          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 select-none">
            <div
              onPointerDown={(ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                const startX = ev.clientX;
                const startY = ev.clientY;
                const orig = { ...textPromptPos };
                textDragRef.current = {
                  startClientX: startX,
                  startClientY: startY,
                  origX: orig.x,
                  origY: orig.y,
                  origCanvasX: orig.canvasX,
                  origCanvasY: orig.canvasY,
                };
                const onMove = (me: PointerEvent) => {
                  const d = textDragRef.current;
                  const box = containerRef.current?.getBoundingClientRect();
                  if (!d || !box) return;
                  const dx = me.clientX - d.startClientX;
                  const dy = me.clientY - d.startClientY;
                  setTextPromptPos((prev) =>
                    prev
                      ? {
                          ...prev,
                          x: Math.max(6, Math.min(box.width - 220, d.origX + dx)),
                          y: Math.max(44, Math.min(box.height - 64, d.origY + dy)),
                          canvasX: Math.max(8, Math.min(box.width - 24, d.origCanvasX + dx)),
                          canvasY: Math.max(20, Math.min(box.height - 12, d.origCanvasY + dy)),
                        }
                      : null
                  );
                };
                const onUp = () => {
                  textDragRef.current = null;
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
              title="Hier anfassen & Textfeld frei über das Blatt schieben"
              className="cursor-move inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2 py-0.5 font-bold text-slate-700 touch-none"
            >
              <span>✥ Verschieben</span>
            </div>
            <div className="flex items-center gap-0.5">
              {([
                [16, 'S'],
                [24, 'M'],
                [36, 'L'],
                [52, 'XL'],
              ] as const).map(([sz, lbl]) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setTextFontSize(sz)}
                  className={`px-1.5 py-0.5 rounded-md font-bold transition ${
                    textFontSize === sz
                      ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              <button
                type="button"
                onClick={() => { setTextPromptPos(null); setTextDraft(''); }}
                className="ml-1 px-1.5 py-0.5 rounded-md text-slate-400 hover:text-rose-600 font-bold"
                title="Abbrechen"
              >
                ✕
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              type="text"
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTextOverlay();
                if (e.key === 'Escape') { setTextPromptPos(null); setTextDraft(''); }
              }}
              style={{ color, fontSize: `${Math.min(22, Math.max(13, Math.round(textFontSize * 0.62)))}px` }}
              placeholder="Text eingeben…"
              className="px-2 py-1 font-bold outline-none w-48 bg-slate-50 rounded-lg border border-slate-200"
            />
            <button
              type="button"
              onClick={commitTextOverlay}
              className="rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-2.5 py-1.5 text-xs font-bold shadow-xs"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* 🎡 360° PROFI-FARBENRAD */}
      {wheelPos && (
        <div
          style={{ left: wheelPos.x - 115, top: wheelPos.y - 115, width: 230, height: 230 }}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute z-40 rounded-full bg-slate-900/92 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.45)] border border-white/20 flex items-center justify-center animate-in fade-in zoom-in-95 duration-100"
        >
          <svg width="230" height="230" viewBox="0 0 230 230" className="overflow-visible">
            {WHEEL_COLORS.map((segColor, idx) => {
              const stepAngle = 360 / WHEEL_COLORS.length;
              const d = describeDonutSector(115, 115, 108, 72, idx * stepAngle + 1.2, (idx + 1) * stepAngle - 1.2);
              const isSelected = color.toLowerCase() === segColor.toLowerCase() && tool !== 'eraser';
              return (
                <path
                  key={segColor}
                  d={d}
                  fill={segColor}
                  stroke={isSelected ? '#FFFFFF' : 'rgba(15,23,42,0.5)'}
                  strokeWidth={isSelected ? 3 : 1}
                  className="cursor-pointer hover:opacity-90 transition-opacity"
                  onClick={() => { setColor(segColor); if (tool === 'eraser') setTool('pen'); setWheelPos(null); }}
                />
              );
            })}
          </svg>
          <div className="absolute inset-[46px] rounded-full bg-slate-950/90 border border-white/15 flex flex-col items-center justify-center gap-1.5 p-2">
            <div className="grid grid-cols-3 gap-1">
              {toolItems.map((ti) => (
                <button
                  key={ti.id}
                  type="button"
                  title={ti.label}
                  onClick={() => { setTool(ti.id); setWheelPos(null); }}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition ${tool === ti.id ? 'bg-white text-slate-950 shadow' : 'text-slate-300 hover:bg-white/15'}`}
                >
                  {ti.icon}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              <button type="button" onClick={() => { setColor('#0F172A'); if (tool === 'eraser') setTool('pen'); setWheelPos(null); }} className="w-4 h-4 rounded-full bg-slate-950 border border-white/60" title="Tiefschwarz" />
              <button type="button" onClick={() => { setColor('#FFFFFF'); if (tool === 'eraser') setTool('pen'); setWheelPos(null); }} className="w-4 h-4 rounded-full bg-white border border-slate-400" title="Reinweiß" />
              {([3, 6, 12] as StrokeWidthPreset[]).map((sw, i) => (
                <button key={sw} type="button" onClick={() => { setStrokeWidth(sw); setWheelPos(null); }} className={`w-5 h-5 rounded-full flex items-center justify-center ${strokeWidth === sw ? 'bg-white/25' : 'hover:bg-white/10'}`}>
                  <span style={{ width: 4 + i * 3, height: 4 + i * 3, backgroundColor: color }} className="rounded-full block" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
