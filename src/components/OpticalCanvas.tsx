import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AnimalEntry, DailySpecimenSpec, LensId, SpecimenCredit } from '../types/specimen';
import { FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from '../shaders/opticalShaders';
import { renderOpticalFallback2D } from './opticalCanvasFallback';

interface OpticalCanvasProps {
  specimen: DailySpecimenSpec;
  animal: AnimalEntry;
  credit?: SpecimenCredit;
  activeLens: LensId;
  darkTheme: boolean;
  debugFocalMode?: boolean;
  onDebugFocalSelect?: (coords: { x: number; y: number }) => void;
}

const LENS_INDEX: Record<LensId, number> = {
  macro: 0,
  etching: 1,
  thermal: 2,
  scale: 3,
  reveal: 4,
};

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (Number.isNaN(n)) return [0.4, 0.5, 0.4];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[OpticalCanvas] Shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export const OpticalCanvas: React.FC<OpticalCanvasProps> = ({
  specimen,
  animal,
  credit,
  activeLens,
  darkTheme,
  debugFocalMode = false,
  onDebugFocalSelect,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [usingFallback2D, setUsingFallback2D] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  // Smooth HUD state (throttled/synced for lightweight overlays)
  const [hudLoupePos, setHudLoupePos] = useState({ x: 0.5, y: 0.5 });
  const [thermalReadout, setThermalReadout] = useState<string>('37.4°C');
  const [thermalHudPos, setThermalHudPos] = useState<{ x: number; y: number } | null>(null);
  const [debugClicked, setDebugClicked] = useState<{ x: number; y: number } | null>(null);

  // Mutable animation & WebGL state refs
  const imgRef = useRef<HTMLImageElement | null>(null);
  const sampleDataRef = useRef<{ data: Uint8ClampedArray; w: number; h: number } | null>(null);
  const glStateRef = useRef<{
    gl: WebGL2RenderingContext;
    program: WebGLProgram;
    texture: WebGLTexture;
    vao: WebGLVertexArrayObject;
    uniforms: {
      uTexture: WebGLUniformLocation | null;
      uResolution: WebGLUniformLocation | null;
      uImageRes: WebGLUniformLocation | null;
      uFocalPoint: WebGLUniformLocation | null;
      uPanOffset: WebGLUniformLocation | null;
      uPointer: WebGLUniformLocation | null;
      uPointerActive: WebGLUniformLocation | null;
      uMacroZoom: WebGLUniformLocation | null;
      uLoupeRadiusPx: WebGLUniformLocation | null;
      uLens: WebGLUniformLocation | null;
      uPrevLens: WebGLUniformLocation | null;
      uTransition: WebGLUniformLocation | null;
      uTime: WebGLUniformLocation | null;
      uDarkTheme: WebGLUniformLocation | null;
      uBiomeColor: WebGLUniformLocation | null;
    };
  } | null>(null);

  const animRef = useRef({
    targetPointer: { x: 0.5, y: 0.5 },
    pointer: { x: 0.5, y: 0.5 },
    panOffset: { x: 0, y: 0 },
    targetPan: { x: 0, y: 0 },
    isDragging: false,
    dragStart: { x: 0, y: 0 },
    dragBasePan: { x: 0, y: 0 },
    pointerActive: 0,
    currLens: LENS_INDEX[activeLens],
    prevLens: LENS_INDEX[activeLens],
    transition: 1,
    transitionStartMs: 0,
    transitionDurationMs: 380,
    needsRender: true,
    lastHudSyncMs: 0,
  });

  const specimenSrc = credit?.imagePath || `/specimens/${specimen.animalId}.webp`;
  const biomeRgb = useMemo(() => hexToRgbNorm(specimen.biomeSwatches[0]), [specimen.biomeSwatches]);

  // Reset pan & load image whenever specimen changes
  useEffect(() => {
    setImageLoaded(false);
    setImageError(false);
    setHasInteracted(false);
    setDebugClicked(null);

    const anim = animRef.current;
    anim.targetPointer = { x: 0.5, y: 0.5 };
    anim.pointer = { x: 0.5, y: 0.5 };
    anim.panOffset = { x: 0, y: 0 };
    anim.targetPan = { x: 0, y: 0 };
    anim.currLens = LENS_INDEX[activeLens];
    anim.prevLens = LENS_INDEX[activeLens];
    anim.transition = 1;
    anim.needsRender = true;
    setHudLoupePos({ x: 0.5, y: 0.5 });

    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      imgRef.current = img;

      // Build tiny 64x64 pixel lookup buffer for O(1) thermal probe readout
      try {
        const off = document.createElement('canvas');
        off.width = 64;
        off.height = 64;
        const offCtx = off.getContext('2d');
        if (offCtx) {
          offCtx.drawImage(img, 0, 0, 64, 64);
          const imgData = offCtx.getImageData(0, 0, 64, 64);
          sampleDataRef.current = { data: imgData.data, w: 64, h: 64 };
        }
      } catch {
        sampleDataRef.current = null;
      }

      // Upload to WebGL texture if initialized
      const glState = glStateRef.current;
      if (glState) {
        const { gl, texture } = glState;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
      }

      animRef.current.needsRender = true;
      setImageLoaded(true);
    };
    img.onerror = () => {
      if (cancelled) return;
      setImageError(true);
    };
    img.src = specimenSrc;

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specimenSrc, specimen.specimenNumber]);

  // Trigger lens transition & shutter blink on activeLens change
  useEffect(() => {
    const nextIdx = LENS_INDEX[activeLens];
    const anim = animRef.current;
    if (anim.currLens !== nextIdx) {
      anim.prevLens = anim.currLens;
      anim.currLens = nextIdx;
      anim.transition = 0;
      anim.transitionStartMs = performance.now();
      anim.transitionDurationMs = activeLens === 'reveal' ? 680 : 360;
      anim.needsRender = true;

      setShutterFlash(true);
      const t = window.setTimeout(() => setShutterFlash(false), 140);
      return () => window.clearTimeout(t);
    }
  }, [activeLens]);

  // Trigger redraw on theme change
  useEffect(() => {
    animRef.current.needsRender = true;
  }, [darkTheme]);

  // Initialize WebGL2 pipeline (or Canvas 2D fallback) and manage resize + animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || debugFocalMode) return;

    let fallback2D = false;
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      gl = null;
    }

    if (!gl) {
      fallback2D = true;
      setUsingFallback2D(true);
    } else {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
      const program = gl.createProgram();

      if (!vs || !fs || !program) {
        fallback2D = true;
        setUsingFallback2D(true);
      } else {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          console.warn('[OpticalCanvas] Program link error:', gl.getProgramInfoLog(program));
          gl.deleteProgram(program);
          fallback2D = true;
          setUsingFallback2D(true);
        } else {
          setUsingFallback2D(false);

          const vao = gl.createVertexArray()!;
          gl.bindVertexArray(vao);
          const vbo = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
            gl.STATIC_DRAW
          );
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

          const texture = gl.createTexture()!;
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

          // Initialize 1x1 placeholder pixel until specimen image loads
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            1,
            1,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            new Uint8Array([24, 26, 24, 255])
          );

          if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgRef.current);
            gl.generateMipmap(gl.TEXTURE_2D);
          }

          const uniforms = {
            uTexture: gl.getUniformLocation(program, 'uTexture'),
            uResolution: gl.getUniformLocation(program, 'uResolution'),
            uImageRes: gl.getUniformLocation(program, 'uImageRes'),
            uFocalPoint: gl.getUniformLocation(program, 'uFocalPoint'),
            uPanOffset: gl.getUniformLocation(program, 'uPanOffset'),
            uPointer: gl.getUniformLocation(program, 'uPointer'),
            uPointerActive: gl.getUniformLocation(program, 'uPointerActive'),
            uMacroZoom: gl.getUniformLocation(program, 'uMacroZoom'),
            uLoupeRadiusPx: gl.getUniformLocation(program, 'uLoupeRadiusPx'),
            uLens: gl.getUniformLocation(program, 'uLens'),
            uPrevLens: gl.getUniformLocation(program, 'uPrevLens'),
            uTransition: gl.getUniformLocation(program, 'uTransition'),
            uTime: gl.getUniformLocation(program, 'uTime'),
            uDarkTheme: gl.getUniformLocation(program, 'uDarkTheme'),
            uBiomeColor: gl.getUniformLocation(program, 'uBiomeColor'),
          };

          glStateRef.current = { gl, program, texture, vao, uniforms };
        }
      }
    }

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        animRef.current.needsRender = true;
      }
    };

    syncCanvasSize();
    const resizeObserver = new ResizeObserver(syncCanvasSize);
    resizeObserver.observe(container);

    let rafId = 0;
    const renderLoop = (nowMs: number) => {
      const anim = animRef.current;
      const img = imgRef.current;

      // Smooth pointer & pan interpolation
      const dx = anim.targetPointer.x - anim.pointer.x;
      const dy = anim.targetPointer.y - anim.pointer.y;
      const pxDiff = anim.targetPan.x - anim.panOffset.x;
      const pyDiff = anim.targetPan.y - anim.panOffset.y;

      const pointerMoving = Math.abs(dx) > 0.0004 || Math.abs(dy) > 0.0004;
      const panMoving = Math.abs(pxDiff) > 0.0003 || Math.abs(pyDiff) > 0.0003;

      if (pointerMoving) {
        anim.pointer.x += dx * 0.28;
        anim.pointer.y += dy * 0.28;
        anim.needsRender = true;
      } else {
        anim.pointer.x = anim.targetPointer.x;
        anim.pointer.y = anim.targetPointer.y;
      }

      if (panMoving) {
        anim.panOffset.x += pxDiff * 0.25;
        anim.panOffset.y += pyDiff * 0.25;
        anim.needsRender = true;
      } else {
        anim.panOffset.x = anim.targetPan.x;
        anim.panOffset.y = anim.targetPan.y;
      }

      // Transition progress
      if (anim.transition < 1) {
        const elapsed = nowMs - anim.transitionStartMs;
        const raw = Math.min(1, Math.max(0, elapsed / anim.transitionDurationMs));
        // Cubic ease-out
        anim.transition = 1 - Math.pow(1 - raw, 3);
        anim.needsRender = true;
      }

      // Sync SVG HUD loupe coordinates cleanly
      if (anim.currLens === 0 && (pointerMoving || anim.needsRender) && nowMs - anim.lastHudSyncMs > 14) {
        anim.lastHudSyncMs = nowMs;
        setHudLoupePos({ x: anim.pointer.x, y: anim.pointer.y });
      }

      // Thermal lens runs continuous subtle scanlines
      const isThermal = anim.currLens === 2;
      if (isThermal) {
        anim.needsRender = true;
      }

      if (anim.needsRender && img && img.complete && img.naturalWidth > 0) {
        anim.needsRender = false;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const cssWidth = canvas.width / dpr;
        const loupeCssRadius = cssWidth < 520 ? 64 : 84;

        if (!fallback2D && glStateRef.current) {
          const { gl: ctxGl, program, texture, vao, uniforms } = glStateRef.current;
          ctxGl.viewport(0, 0, canvas.width, canvas.height);
          ctxGl.useProgram(program);
          ctxGl.bindVertexArray(vao);
          ctxGl.activeTexture(ctxGl.TEXTURE0);
          ctxGl.bindTexture(ctxGl.TEXTURE_2D, texture);

          ctxGl.uniform1i(uniforms.uTexture, 0);
          ctxGl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
          ctxGl.uniform2f(uniforms.uImageRes, img.naturalWidth, img.naturalHeight);
          ctxGl.uniform2f(uniforms.uFocalPoint, specimen.focalPoint.x, specimen.focalPoint.y);
          ctxGl.uniform2f(uniforms.uPanOffset, anim.panOffset.x, anim.panOffset.y);
          ctxGl.uniform2f(uniforms.uPointer, anim.pointer.x, anim.pointer.y);
          ctxGl.uniform1f(uniforms.uPointerActive, anim.pointerActive);
          ctxGl.uniform1f(uniforms.uMacroZoom, specimen.macroZoom);
          ctxGl.uniform1f(uniforms.uLoupeRadiusPx, loupeCssRadius * dpr);
          ctxGl.uniform1i(uniforms.uLens, anim.currLens);
          ctxGl.uniform1i(uniforms.uPrevLens, anim.prevLens);
          ctxGl.uniform1f(uniforms.uTransition, anim.transition);
          ctxGl.uniform1f(uniforms.uTime, nowMs * 0.001);
          ctxGl.uniform1f(uniforms.uDarkTheme, darkTheme ? 1.0 : 0.0);
          ctxGl.uniform3f(uniforms.uBiomeColor, biomeRgb[0], biomeRgb[1], biomeRgb[2]);

          ctxGl.drawArrays(ctxGl.TRIANGLES, 0, 6);
        } else {
          const ctx2d = canvas.getContext('2d');
          if (ctx2d) {
            renderOpticalFallback2D({
              ctx: ctx2d,
              img,
              width: canvas.width,
              height: canvas.height,
              lens: activeLens,
              focalPoint: specimen.focalPoint,
              panOffset: anim.panOffset,
              pointer: anim.pointer,
              macroZoom: specimen.macroZoom,
              loupeRadius: loupeCssRadius * dpr,
              darkTheme,
              transition: anim.transition,
              biomeHex: specimen.biomeSwatches[0],
            });
          }
        }
      }

      rafId = window.requestAnimationFrame(renderLoop);
    };

    rafId = window.requestAnimationFrame(renderLoop);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setUsingFallback2D(true);
      fallback2D = true;
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      if (glStateRef.current) {
        const { gl: ctxGl, program, texture, vao } = glStateRef.current;
        ctxGl.deleteTexture(texture);
        ctxGl.deleteProgram(program);
        ctxGl.deleteVertexArray(vao);
        glStateRef.current = null;
      }
    };
  }, [
    activeLens,
    biomeRgb,
    darkTheme,
    debugFocalMode,
    specimen.focalPoint.x,
    specimen.focalPoint.y,
    specimen.macroZoom,
    specimen.biomeSwatches,
  ]);

  const updatePointerFromClient = (clientX: number, clientY: number, isTouch: boolean) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    // Mobile Ergonomics: offset loupe 52px above finger on touch so thumb never blocks texture
    const effectiveY = isTouch && activeLens === 'macro' ? clientY - 52 : clientY;
    const nx = Math.min(0.95, Math.max(0.05, (clientX - rect.left) / rect.width));
    const ny = Math.min(0.95, Math.max(0.05, (effectiveY - rect.top) / rect.height));

    const anim = animRef.current;
    anim.targetPointer = { x: nx, y: ny };
    anim.pointerActive = 1;
    anim.needsRender = true;

    // Gentle bounded pan in Macro mode so player can inspect texture neighborhood without escaping macro patch
    if (activeLens === 'macro') {
      if (anim.isDragging) {
        const dxNorm = (clientX - anim.dragStart.x) / rect.width;
        const dyNorm = (clientY - anim.dragStart.y) / rect.height;
        anim.targetPan = {
          x: Math.max(-0.085, Math.min(0.085, anim.dragBasePan.x - dxNorm * 0.14)),
          y: Math.max(-0.085, Math.min(0.085, anim.dragBasePan.y - dyNorm * 0.14)),
        };
      } else {
        anim.targetPan = {
          x: (nx - 0.5) * 0.05,
          y: (ny - 0.5) * 0.05,
        };
      }
    }

    // Live cursor thermal readout for FLIR Thermal Scan
    if (activeLens === 'thermal' && sampleDataRef.current && imgRef.current) {
      const { data, w, h } = sampleDataRef.current;
      const ca = rect.width / rect.height;
      const ia = imgRef.current.naturalWidth / Math.max(1, imgRef.current.naturalHeight);
      const spanX = Math.max(1, ca / ia) / 0.95;
      const spanY = Math.max(1, ia / ca) / 0.95;
      const rawX = (clientX - rect.left) / rect.width;
      const rawY = (clientY - rect.top) / rect.height;
      const uvX = 0.5 + (rawX - 0.5) * spanX;
      const uvY = 0.5 + (rawY - 0.5) * spanY;
      setThermalHudPos({ x: rawX, y: rawY });

      if (uvX >= 0 && uvX <= 1 && uvY >= 0 && uvY <= 1) {
        const px = Math.min(w - 1, Math.max(0, Math.floor(uvX * w)));
        const py = Math.min(h - 1, Math.max(0, Math.floor(uvY * h)));
        const idx = (py * w + px) * 4;
        const r = (data[idx] ?? 0) / 255;
        const g = (data[idx + 1] ?? 0) / 255;
        const b = (data[idx + 2] ?? 0) / 255;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const proximity = 1 - Math.min(1, Math.hypot(uvX - 0.5, uvY - 0.5) * 1.4);
        const tempC = 14.2 + lum * 17.5 + proximity * 9.8;
        setThermalReadout(`${tempC.toFixed(1)}°C`);
      } else {
        setThermalReadout('14.0°C');
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (debugFocalMode) return;
    setHasInteracted(true);
    const isTouch = e.pointerType === 'touch';
    const anim = animRef.current;
    anim.isDragging = true;
    anim.dragStart = { x: e.clientX, y: e.clientY };
    anim.dragBasePan = { ...anim.targetPan };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updatePointerFromClient(e.clientX, e.clientY, isTouch);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (debugFocalMode) return;
    const isTouch = e.pointerType === 'touch';
    if (isTouch && !animRef.current.isDragging) return;
    if (e.pointerType !== 'touch') {
      setHasInteracted(true);
    }
    updatePointerFromClient(e.clientX, e.clientY, isTouch);
  };

  const handlePointerUp = () => {
    animRef.current.isDragging = false;
  };

  const handlePointerLeave = () => {
    animRef.current.isDragging = false;
    setThermalHudPos(null);
  };

  // Scale plate comparator proportional values
  const comparatorMetricCm = specimen.comparator === 'human' ? 175 : 18;
  const maxDimCm = Math.max(animal.sizeCm, comparatorMetricCm);
  const specimenBarPct = Math.max(10, Math.round((animal.sizeCm / maxDimCm) * 100));
  const comparatorBarPct = Math.max(10, Math.round((comparatorMetricCm / maxDimCm) * 100));

  // Hidden dev helper (?debug=focal)
  if (debugFocalMode) {
    const activeCoords = debugClicked ?? specimen.focalPoint;
    return (
      <div className="relative w-full overflow-hidden rounded-xl border border-strong bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-recessed px-3 py-2 font-mono text-xs">
          <span>
            FOCAL DEBUGGER · #{String(specimen.specimenNumber).padStart(3, '0')} {animal.commonName}
          </span>
          <span className="text-brass">
            {`focalPoint: { x: ${activeCoords.x.toFixed(2)}, y: ${activeCoords.y.toFixed(2)} }`}
          </span>
        </div>
        <div
          className="relative cursor-crosshair select-none bg-[#111]"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = Number(((e.clientX - rect.left) / rect.width).toFixed(3));
            const y = Number(((e.clientY - rect.top) / rect.height).toFixed(3));
            setDebugClicked({ x, y });
            console.log(`[focal:${specimen.animalId}]`, { x, y });
            onDebugFocalSelect?.({ x, y });
          }}
        >
          <img
            src={specimenSrc}
            alt={animal.commonName}
            className="block max-h-[520px] w-full object-contain"
          />
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${activeCoords.x * 100}%`, top: `${activeCoords.y * 100}%` }}
          >
            <div className="h-10 w-10 rounded-full border-2 border-brass bg-brass/15" />
            <div className="absolute left-1/2 top-0 h-10 w-px -translate-x-1/2 bg-brass" />
            <div className="absolute left-0 top-1/2 h-px w-10 -translate-y-1/2 bg-brass" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      className={`relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-hairline bg-[var(--viewport-bg)] select-none sm:aspect-[16/10] ${
        activeLens === 'macro' ? 'cursor-none touch-none' : 'cursor-crosshair'
      }`}
      role="img"
      aria-label={`Optical viewport inspecting specimen #${specimen.specimenNumber} through ${activeLens} lens`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Mechanical aperture shutter blink overlay on lens transitions */}
      <div
        className={`pointer-events-none absolute inset-0 bg-[#0A0B0A] transition-opacity duration-100 ${
          shutterFlash ? 'opacity-45' : 'opacity-0'
        }`}
      />

      {/* Top optical telemetry corners */}
      <div className="pointer-events-none absolute inset-x-3 top-2.5 flex items-center justify-between font-mono text-[10px] tracking-[0.14em] uppercase">
        <span
          className={`rounded border px-2 py-0.5 backdrop-blur-sm ${
            activeLens === 'etching' && !darkTheme
              ? 'border-black/15 bg-[#F5F1E8]/85 text-[#171918]'
              : activeLens === 'scale' && !darkTheme
              ? 'border-black/15 bg-[#F5F1E8]/85 text-[#171918]'
              : 'border-white/15 bg-black/45 text-[#ECE8DF]'
          }`}
        >
          PLATE #{String(specimen.specimenNumber).padStart(3, '0')} ·{' '}
          {activeLens === 'macro'
            ? `${specimen.macroZoom.toFixed(1)}× MACRO`
            : activeLens === 'etching'
            ? darkTheme
              ? 'SILVERPOINT'
              : 'COPPERPLATE'
            : activeLens === 'thermal'
            ? 'FLIR LWIR'
            : activeLens === 'scale'
            ? 'METRIC PLATE'
            : 'FULL APERTURE'}
        </span>

        {usingFallback2D && (
          <span className="rounded border border-white/15 bg-black/50 px-2 py-0.5 text-[#ECE8DF]">
            2D OPTICS
          </span>
        )}
      </div>

      {/* Lens 01 — Engraved Refractive Loupe Reticle & Zoom Readout */}
      {activeLens === 'macro' && imageLoaded && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${hudLoupePos.x * 100}%`,
            top: `${hudLoupePos.y * 100}%`,
          }}
        >
          <svg
            className="h-[132px] w-[132px] sm:h-[172px] sm:w-[172px]"
            viewBox="0 0 180 180"
            fill="none"
            aria-hidden="true"
          >
            {/* Outer subtle calibrated degree ticks */}
            <circle
              cx="90"
              cy="90"
              r="86"
              stroke="rgba(236, 232, 223, 0.28)"
              strokeWidth="0.75"
              strokeDasharray="2 6"
            />
            {/* Engraved horizontal/vertical hairline ticks */}
            <line x1="90" y1="6" x2="90" y2="20" stroke="#C9A45C" strokeWidth="1" strokeOpacity="0.85" />
            <line x1="90" y1="160" x2="90" y2="174" stroke="#C9A45C" strokeWidth="1" strokeOpacity="0.85" />
            <line x1="6" y1="90" x2="20" y2="90" stroke="#C9A45C" strokeWidth="1" strokeOpacity="0.85" />
            <line x1="160" y1="90" x2="174" y2="90" stroke="#C9A45C" strokeWidth="1" strokeOpacity="0.85" />
            {/* Center micro-crosshair */}
            <line x1="84" y1="90" x2="96" y2="90" stroke="rgba(255,255,255,0.55)" strokeWidth="0.75" />
            <line x1="90" y1="84" x2="90" y2="96" stroke="rgba(255,255,255,0.55)" strokeWidth="0.75" />
          </svg>
          <div className="mt-0.5 flex justify-center">
            <span className="rounded border border-white/15 bg-black/70 px-1.5 py-0.5 font-mono text-[9px] tracking-widest text-[#ECE8DF] tabular-nums">
              {specimen.macroZoom.toFixed(1)}× MACRO
            </span>
          </div>
        </div>
      )}

      {/* Subtle first-interaction cue inside Macro Viewport */}
      {activeLens === 'macro' && imageLoaded && !hasInteracted && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-black/60 px-3 py-1 font-mono text-[10px] tracking-[0.1em] text-[#ECE8DF] backdrop-blur-sm">
          DRAG OR HOVER TO INSPECT TEXTURE
        </div>
      )}

      {/* Lens 03 — FLIR Thermal Cursor Probe & Color Ramp Bar */}
      {activeLens === 'thermal' && imageLoaded && (
        <>
          {thermalHudPos && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${thermalHudPos.x * 100}%`,
                top: `${thermalHudPos.y * 100}%`,
              }}
            >
              <div className="h-6 w-6 rounded-full border border-white/60" />
              <div className="mt-1 whitespace-nowrap rounded border border-white/20 bg-black/75 px-1.5 py-0.5 text-center font-mono text-[10px] text-[#FFFBEB] tabular-nums">
                {thermalReadout}
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute bottom-2.5 right-3 flex items-center gap-2 rounded border border-white/15 bg-black/65 px-2.5 py-1 font-mono text-[9px] text-[#ECE8DF] backdrop-blur-sm">
            <span className="tabular-nums">12°C</span>
            <span
              className="h-1.5 w-16 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #0A0624 0%, #4D1273 25%, #C41E3D 52%, #F59E0B 78%, #FFFBEB 100%)',
              }}
            />
            <span className="tabular-nums">42°C</span>
          </div>
        </>
      )}

      {/* Lens 04 — Scale & Silhouette Precision Metric Comparator + Biome Swatches */}
      {activeLens === 'scale' && imageLoaded && (
        <>
          {/* Comparator Card (Bottom-Left) */}
          <div
            className={`pointer-events-none absolute bottom-2.5 left-3 flex flex-col gap-1.5 rounded-lg border px-2.5 py-2 font-mono text-[10px] backdrop-blur-sm ${
              darkTheme
                ? 'border-white/15 bg-[#111412]/88 text-[#ECE8DF]'
                : 'border-black/15 bg-[#FCF9F2]/92 text-[#171918]'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-[9px] uppercase tracking-[0.12em] opacity-65">SCALE BAR</span>
              <span className="font-semibold text-brass tabular-nums">
                {specimen.scaleMetricLabel}
              </span>
            </div>

            <div className="flex items-end gap-3 pt-0.5">
              {/* Technical Human (1.75m) or Hand (18cm) Vector Drafting Silhouette */}
              <div className="flex items-center gap-1.5">
                {specimen.comparator === 'human' ? (
                  <svg
                    className="h-7 w-4 opacity-80"
                    viewBox="0 0 20 36"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    aria-hidden="true"
                  >
                    <circle cx="10" cy="4.5" r="2.8" />
                    <path d="M6 10h8l1.2 10h-2.4l-.8 13H8l-.8-13H4.8L6 10Z" />
                  </svg>
                ) : (
                  <svg
                    className="h-6 w-5 opacity-80"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    aria-hidden="true"
                  >
                    <path d="M7 13V6.5a1.2 1.2 0 0 1 2.4 0V11M9.4 11V4.5a1.2 1.2 0 0 1 2.4 0V11M11.8 11V5.2a1.2 1.2 0 0 1 2.4 0V11M14.2 11.5V7.5a1.2 1.2 0 0 1 2.4 0v6.5c0 3.6-2.5 6-5.8 6-2.5 0-4.4-1.4-5.5-3.6l-1.4-2.8a1.2 1.2 0 0 1 2.1-1.1L7 14" />
                  </svg>
                )}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1.5">
                    <div
                      className="h-1.5 rounded-sm bg-brass"
                      style={{ width: `${Math.max(16, Math.round(specimenBarPct * 0.68))}px` }}
                    />
                    <span className="text-[9px] tabular-nums">SPECIMEN</span>
                  </div>
                  <div className="flex items-center gap-1.5 opacity-65">
                    <div
                      className="h-1.5 rounded-sm bg-current"
                      style={{ width: `${Math.max(14, Math.round(comparatorBarPct * 0.68))}px` }}
                    />
                    <span className="text-[9px] tabular-nums">
                      {specimen.comparator === 'human' ? 'HUMAN 1.75m' : 'HAND 18cm'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Native Biome Color Swatches (Bottom-Right) */}
          <div
            className={`pointer-events-none absolute bottom-2.5 right-3 flex flex-col items-end gap-1 rounded-lg border px-2 py-1.5 font-mono text-[9px] backdrop-blur-sm sm:px-2.5 sm:py-2 ${
              darkTheme
                ? 'border-white/15 bg-[#111412]/88 text-[#ECE8DF]'
                : 'border-black/15 bg-[#FCF9F2]/92 text-[#171918]'
            }`}
          >
            <span className="hidden tracking-[0.12em] uppercase opacity-75 sm:inline">
              {specimen.biomeLabel}
            </span>
            <span className="max-w-[120px] truncate tracking-[0.1em] uppercase opacity-75 sm:hidden">
              {specimen.biomeLabel}
            </span>
            <div className="flex items-center gap-1.5">
              {specimen.biomeSwatches.map((hex) => (
                <div key={hex} className="flex items-center gap-1">
                  <span
                    className="h-3 w-3 rounded-[2px] border border-black/20"
                    style={{ backgroundColor: hex }}
                  />
                  <span className="hidden opacity-70 sm:inline">{hex}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Loading / Error State */}
      {!imageLoaded && !imageError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--viewport-bg)] font-mono text-xs text-[#ECE8DF]/70">
          <div className="h-5 w-5 animate-spin rounded-full border border-brass/30 border-t-brass" />
          <span className="tracking-[0.16em] uppercase">CALIBRATING OPTICS…</span>
        </div>
      )}

      {imageError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--viewport-bg)] p-4 text-center font-mono text-xs text-[#ECE8DF]/80">
          <span>Specimen optical plate failed to load ({specimenSrc}).</span>
        </div>
      )}
    </div>
  );
};
