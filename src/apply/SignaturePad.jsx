import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, PenTool, RotateCcw, X } from 'lucide-react';

// Fixed export dimensions matching A4 signature slot ratio (~52mm x 14-18mm)
// Every signature is re-stroked at the exact same constant pen width (~0.5mm gel pen on A4)
// and scaled into a balanced target box (568x140) so short names don't blow up larger than longer names.
const EXPORT_WIDTH = 640;
const EXPORT_HEIGHT = 220;
const TARGET_MAX_WIDTH = 568;
const TARGET_MAX_HEIGHT = 140;
const NORMALIZED_PEN_WIDTH = 4.0;
const INK_COLOR = '#1e1b4b';

function renderNormalizedSignaturePng(strokes) {
  const validStrokes = (strokes || []).filter((s) => Array.isArray(s) && s.length > 0);
  if (validStrokes.length === 0) return '';

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const stroke of validStrokes) {
    for (const pt of stroke) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  const rawW = Math.max(1, maxX - minX);
  const rawH = Math.max(1, maxY - minY);

  // Preserve aspect ratio within balanced height/width so short & long names match visually
  const scale = Math.min(TARGET_MAX_WIDTH / rawW, TARGET_MAX_HEIGHT / rawH, 3.0);
  const drawnW = rawW * scale;
  const drawnH = rawH * scale;
  const offsetX = (EXPORT_WIDTH - drawnW) / 2 - minX * scale;
  const offsetY = (EXPORT_HEIGHT - drawnH) / 2 - minY * scale;

  const out = document.createElement('canvas');
  out.width = EXPORT_WIDTH;
  out.height = EXPORT_HEIGHT;
  const ctx = out.getContext('2d');
  ctx.clearRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
  ctx.strokeStyle = INK_COLOR;
  ctx.fillStyle = INK_COLOR;
  ctx.lineWidth = NORMALIZED_PEN_WIDTH;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of validStrokes) {
    if (stroke.length === 1) {
      const x = stroke[0].x * scale + offsetX;
      const y = stroke[0].y * scale + offsetY;
      ctx.beginPath();
      ctx.arc(x, y, NORMALIZED_PEN_WIDTH * 0.5, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(stroke[0].x * scale + offsetX, stroke[0].y * scale + offsetY);
    for (let i = 1; i < stroke.length; i += 1) {
      const prev = stroke[i - 1];
      const curr = stroke[i];
      const midX = ((prev.x + curr.x) / 2) * scale + offsetX;
      const midY = ((prev.y + curr.y) / 2) * scale + offsetY;
      ctx.quadraticCurveTo(prev.x * scale + offsetX, prev.y * scale + offsetY, midX, midY);
    }
    const last = stroke[stroke.length - 1];
    ctx.lineTo(last.x * scale + offsetX, last.y * scale + offsetY);
    ctx.stroke();
  }

  return out.toDataURL('image/png');
}

function DrawingCanvas({ value = '', onChange, disabled = false, height = 176, strokeWidth = 2.8 }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const strokesRef = useRef([]);
  const activeStrokeRef = useRef(null);
  const lastExportedRef = useRef('');
  const initializedRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(Boolean(value));
  const showStroke = Boolean(value) || hasStroke;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (initializedRef.current && value && value === lastExportedRef.current) {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.round(rect.width || 420));
    const cssH = height;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    initializedRef.current = true;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = strokeWidth;

    strokesRef.current = [];
    activeStrokeRef.current = null;

    if (!value) {
      lastExportedRef.current = '';
      return;
    }

    lastExportedRef.current = value;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, cssW, cssH);
      const scale = Math.min((cssW * 0.92) / img.width, (cssH * 0.85) / img.height, 1);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(img, (cssW - drawW) / 2, (cssH - drawH) / 2, drawW, drawH);
    };
    img.src = value;
  }, [value, height, strokeWidth]);

  const getPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e) => {
    if (disabled) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);

    // If an old baked PNG was being previewed and user starts signing fresh, clear old PNG first
    if (strokesRef.current.length === 0 && lastExportedRef.current) {
      const ctx = canvas.getContext('2d');
      const rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, height);
      lastExportedRef.current = '';
    }

    drawingRef.current = true;
    const pt = getPoint(e);
    lastPointRef.current = pt;
    const stroke = [pt];
    activeStrokeRef.current = stroke;
    strokesRef.current.push(stroke);

    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.fillStyle = INK_COLOR;
    ctx.arc(pt.x, pt.y, strokeWidth * 0.5, 0, Math.PI * 2);
    ctx.fill();
    setHasStroke(true);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current || disabled) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getPoint(e);
    const prev = lastPointRef.current || pt;

    if (activeStrokeRef.current) {
      activeStrokeRef.current.push(pt);
    }

    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const finishStroke = (e) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    activeStrokeRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore if pointer was not captured
    }
    if (onChange && strokesRef.current.length > 0) {
      const exported = renderNormalizedSignaturePng(strokesRef.current);
      lastExportedRef.current = exported;
      onChange(exported);
    }
  };

  return (
    <div className={`sig-pad-box ${disabled ? 'is-disabled' : ''}`}>
      <canvas
        ref={canvasRef}
        className="sig-pad-canvas"
        style={{ height }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />
      {!showStroke && (
        <div className="sig-pad-placeholder">
          ใช้นิ้ว ปากกา (Apple Pencil) หรือเมาส์เซ็นชื่อลงในกรอบนี้
        </div>
      )}
      <div className="sig-pad-baseline" aria-hidden="true" />
    </div>
  );
}

export default function SignaturePad({
  label,
  hint,
  value = '',
  onChange,
  disabled = false,
  height = 176,
}) {
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [fsDraft, setFsDraft] = useState('');
  const [padKey, setPadKey] = useState(0);

  useEffect(() => {
    if (!fullscreenOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [fullscreenOpen]);

  const openFullscreen = () => {
    if (disabled) return;
    setFsDraft(value || '');
    setPadKey((k) => k + 1);
    setFullscreenOpen(true);
  };

  const confirmFullscreen = () => {
    onChange?.(fsDraft);
    setFullscreenOpen(false);
  };

  return (
    <div className="sig-pad-wrap">
      <div className="sig-pad-head">
        <div>
          <div className="sig-pad-label">
            <PenTool size={14} /> {label}
          </div>
          {hint && <div className="sig-pad-hint">{hint}</div>}
        </div>
        {!disabled && (
          <div className="sig-pad-actions">
            <button
              type="button"
              className="btn-purple sig-pad-btn"
              onClick={openFullscreen}
            >
              <PenTool size={13} /> {value ? 'เซ็นใหม่' : 'แตะเพื่อเซ็นชื่อ'}
            </button>
            {Boolean(value) && (
              <button
                type="button"
                className="btn-outline sig-pad-btn"
                onClick={() => onChange?.('')}
              >
                <RotateCcw size={13} /> ล้างลายเซ็น
              </button>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        className={`sig-preview-card ${value ? 'has-sig' : ''} ${disabled ? 'is-disabled' : ''}`}
        style={{ minHeight: Math.min(height, 148) }}
        onClick={openFullscreen}
        disabled={disabled}
      >
        {value ? (
          <>
            <img src={value} alt={label} className="sig-preview-img" />
            <div className="sig-pad-baseline" aria-hidden="true" />
            {!disabled && <span className="sig-preview-badge">แตะเพื่อเซ็นใหม่</span>}
          </>
        ) : (
          <div className="sig-preview-empty">
            <div className="sig-preview-icon">
              <PenTool size={20} />
            </div>
            <strong>{disabled ? 'ยังไม่มีลายเซ็น' : 'แตะที่นี่เพื่อเปิดกรอบเซ็นชื่อ'}</strong>
            {!disabled && <span>เปิดหน้าต่างเซ็นแบบเต็มจอ ป้องกันการเผลอขีดโดนตอนเลื่อนหน้า</span>}
          </div>
        )}
      </button>

      {fullscreenOpen && createPortal(
        <div className="sig-fs-backdrop" role="dialog" aria-modal="true" aria-label={label}>
          <div className="sig-fs-modal">
            <div className="sig-fs-head">
              <div>
                <strong>{label}</strong>
                <span>ใช้นิ้ว ปากกา หรือเมาส์เซ็นชื่อในกรอบด้านล่าง (ระบบจะปรับขนาดเส้นปากกาให้เท่ากันอัตโนมัติ)</span>
              </div>
              <button
                type="button"
                className="btn-outline sig-pad-btn"
                onClick={() => setFullscreenOpen(false)}
              >
                <X size={15} /> ปิด
              </button>
            </div>

            <div className="sig-fs-body">
              <DrawingCanvas
                key={padKey}
                value={fsDraft}
                onChange={setFsDraft}
                disabled={false}
                height={Math.min(340, Math.max(220, Math.round((typeof window !== 'undefined' ? window.innerHeight : 600) * 0.52)))}
                strokeWidth={2.8}
              />
            </div>

            <div className="sig-fs-foot">
              <button
                type="button"
                className="btn-outline"
                onClick={() => {
                  setFsDraft('');
                  setPadKey((k) => k + 1);
                }}
              >
                <RotateCcw size={15} /> ล้างเซ็นใหม่
              </button>
              <button
                type="button"
                className="btn-purple"
                disabled={!fsDraft}
                onClick={confirmFullscreen}
              >
                <Check size={16} /> ใช้ลายเซ็นนี้
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
