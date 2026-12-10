import React, { useRef, useEffect, useState, useMemo } from 'react';
import { Layers, CheckCircle2, Zap } from 'lucide-react';
import { Card, CardHeader, CardContent } from '../ui/Card';
import { useLanguage } from '../../context/LanguageContext';

const MAX_RENDER_CELLS = 480;

const DynamicPanelLayout = ({
  roofArea = 100,
  panelCount = 40,
  panelDimensions = { width: 2.0, height: 1.0, area: 2.0, power: 400 },
}) => {
  const { t } = useLanguage();
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const count = Math.max(1, Math.round(panelCount || 0));
  const renderCount = Math.min(count, MAX_RENDER_CELLS);
  const isScaledPreview = count > MAX_RENDER_CELLS;

  const [hoveredIndex, setHoveredIndex] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 340, height: 260 });

  // Determine optimal columns & rows based on bounded render count so large areas never freeze UI
  const { cols, rows } = useMemo(() => {
    let calculatedCols;
    if (renderCount <= 12) calculatedCols = Math.max(3, renderCount);
    else if (renderCount <= 30) calculatedCols = 6;
    else if (renderCount <= 80) calculatedCols = 8;
    else if (renderCount <= 180) calculatedCols = 12;
    else if (renderCount <= 360) calculatedCols = 18;
    else calculatedCols = 24;

    const calculatedRows = Math.ceil(renderCount / calculatedCols);
    return { cols: calculatedCols, rows: calculatedRows };
  }, [renderCount]);

  // Responsive resize observer for container
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0) {
        setDimensions({
          width: Math.floor(rect.width),
          height: 280,
        });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // High-performance Canvas rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = dimensions.width;
    const height = dimensions.height;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    // Midnight Navy rooftop deck canvas
    ctx.fillStyle = '#0B1424';
    ctx.fillRect(0, 0, width, height);

    // Subtle dashed Solar Gold roof perimeter guide
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 166, 35, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(10, 10, width - 20, height - 20);
    ctx.restore();

    const paddingX = 18;
    const paddingY = 18;
    const availW = width - paddingX * 2;
    const availH = height - paddingY * 2;

    const gap = renderCount > 240 ? 1 : renderCount > 80 ? 1.5 : 2;
    const cellW = (availW - (cols - 1) * gap) / cols;
    const cellH = Math.min(cellW * 1.6, (availH - (rows - 1) * gap) / rows);

    const totalContentH = rows * cellH + (rows - 1) * gap;
    const offsetY = paddingY + Math.max(0, (availH - totalContentH) / 2);

    for (let i = 0; i < renderCount; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = paddingX + c * (cellW + gap);
      const y = offsetY + r * (cellH + gap);

      const isHovered = hoveredIndex === i;

      if (isHovered) {
        ctx.fillStyle = '#FFC857';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
      } else {
        ctx.fillStyle = '#14335C';
        ctx.strokeStyle = 'rgba(245, 166, 35, 0.34)';
        ctx.lineWidth = 0.75;
      }

      ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeRect(x, y, cellW, cellH);

      if (cellH >= 6 && cellW >= 4) {
        ctx.fillStyle = isHovered ? 'rgba(11, 20, 36, 0.45)' : 'rgba(191, 219, 254, 0.25)';
        const line1Y = y + cellH * 0.33;
        const line2Y = y + cellH * 0.66;
        ctx.fillRect(x + 1, line1Y, Math.max(1, cellW - 2), 0.75);
        ctx.fillRect(x + 1, line2Y, Math.max(1, cellW - 2), 0.75);
      }
    }
  }, [renderCount, cols, rows, dimensions, hoveredIndex]);

  const handleMouseMove = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const paddingX = 18;
    const paddingY = 18;
    const availW = dimensions.width - paddingX * 2;
    const availH = dimensions.height - paddingY * 2;
    const gap = renderCount > 240 ? 1 : renderCount > 80 ? 1.5 : 2;
    const cellW = (availW - (cols - 1) * gap) / cols;
    const cellH = Math.min(cellW * 1.6, (availH - (rows - 1) * gap) / rows);
    const totalContentH = rows * cellH + (rows - 1) * gap;
    const offsetY = paddingY + Math.max(0, (availH - totalContentH) / 2);

    const c = Math.floor((mx - paddingX) / (cellW + gap));
    const r = Math.floor((my - offsetY) / (cellH + gap));

    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      const idx = r * cols + c;
      if (idx < renderCount) {
        setHoveredIndex(idx);
        return;
      }
    }
    setHoveredIndex(null);
  };

  const handleMouseLeave = () => {
    setHoveredIndex(null);
  };

  const usableRoofArea = Math.round(count * (panelDimensions.area || 2.0) * 10) / 10;
  const coveragePercent =
    roofArea > 0 ? Math.min(95, Math.round((usableRoofArea / roofArea) * 100)) : 80;

  return (
    <Card className="overflow-hidden p-0">
      <div className="pointer-events-none relative h-0.5 w-full overflow-hidden bg-slate-100">
        <div className="animate-dash-shimmer h-full w-1/3 bg-gradient-to-r from-transparent via-[#F5A623] to-transparent" />
      </div>
      <CardHeader
        title={t('dynamicPanelLayoutTitle')}
        className="mb-0 px-6 pt-6"
        action={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#10B981] tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            {count.toLocaleString('en-IN')} Modules Active
          </span>
        }
      />
      <CardContent className="p-6">
        <div
          ref={containerRef}
          className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0B1424] p-2 shadow-inner"
        >
          <canvas
            ref={canvasRef}
            style={{ width: dimensions.width, height: dimensions.height }}
            className="mx-auto block cursor-crosshair rounded-xl"
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          />

          {/* Dynamic Grid Layout Badge */}
          <div className="pointer-events-none absolute bottom-4 right-4 z-20 flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1424]/90 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-md tabular-nums">
            <Layers size={12} className="text-[#FFC857]" />
            <span>
              {cols} Col × {rows} Row {isScaledPreview ? 'Preview' : 'Layout'}
            </span>
          </div>

          {/* Hover Module Tooltip */}
          {hoveredIndex !== null && (
            <div className="pointer-events-none absolute left-4 top-4 z-20 flex items-center gap-1.5 rounded-lg border border-[#F5A623]/40 bg-[#0B1424]/95 px-2.5 py-1.5 text-[11px] font-semibold text-[#FFC857] shadow-lg backdrop-blur-md">
              <Zap size={12} className="text-[#FFC857]" />
              <span>
                {isScaledPreview ? 'Array Zone' : 'Module'} #{hoveredIndex + 1} (400W Mono PERC)
              </span>
            </div>
          )}
        </div>

        {/* Layout Specifications Footer */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3.5 text-xs sm:grid-cols-3">
          <div>
            <span className="block text-[#64748B]">{t('moduleDimensions')}</span>
            <span className="mt-0.5 block font-semibold text-[#172033] tabular-nums">
              {panelDimensions.width}m × {panelDimensions.height}m (
              {(panelDimensions.area || 2).toFixed(1)} m²)
            </span>
          </div>
          <div>
            <span className="block text-[#64748B]">{t('rooftopUtilization')}</span>
            <span className="mt-0.5 block font-semibold text-[#172033] tabular-nums">
              {coveragePercent}% ({usableRoofArea.toLocaleString('en-IN')} m²)
            </span>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <span className="block text-[#64748B]">{t('arrayAzimuth')}</span>
            <span className="mt-0.5 flex items-center gap-1 font-semibold text-[#10B981]">
              <CheckCircle2 size={12} />
              {t('optimalSouth')}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default DynamicPanelLayout;
