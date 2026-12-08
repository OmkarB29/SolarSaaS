import React, { useMemo } from 'react';

const VX = 695;
const VY = 538;
const GROUND_Y = 1000;

const projectPoint = (u, t, lift = 0) => ({
  x: VX + (u - VX) * t,
  y: VY + (GROUND_Y - VY) * t - lift * t,
});

const ROW_CONFIGS = [
  { tBack: 0.09, tFront: 0.13, opacity: 0.62 },
  { tBack: 0.16, tFront: 0.225, opacity: 0.76 },
  { tBack: 0.265, tFront: 0.365, opacity: 0.88 },
  { tBack: 0.415, tFront: 0.56, opacity: 0.95 },
  { tBack: 0.62, tFront: 0.83, opacity: 1 },
  { tBack: 0.89, tFront: 1.08, opacity: 1 },
];

const PANEL_COLUMNS = [
  [-290, -90],
  [-60, 140],
  [170, 370],
  [400, 600],
  [630, 830],
  [860, 1060],
  [1090, 1290],
];

const ROOF_GRID_US = [-520, -240, 20, 260, 480, 700, 920, 1140, 1380];

const STARS = [
  { id: 1, x: '9%', y: '10%', size: 2, twinkle: '4.5s', delay: '0.2s' },
  { id: 2, x: '22%', y: '16%', size: 1.5, twinkle: '6s', delay: '1.1s' },
  { id: 3, x: '37%', y: '8%', size: 2, twinkle: '5.2s', delay: '2.3s' },
  { id: 4, x: '49%', y: '19%', size: 1.5, twinkle: '4.8s', delay: '0.7s' },
  { id: 5, x: '63%', y: '11%', size: 2, twinkle: '6.4s', delay: '1.8s' },
  { id: 6, x: '78%', y: '14%', size: 1.5, twinkle: '5.5s', delay: '0.4s' },
  { id: 7, x: '89%', y: '9%', size: 2, twinkle: '4.9s', delay: '2.9s' },
  { id: 8, x: '15%', y: '28%', size: 1.5, twinkle: '6.2s', delay: '1.5s' },
  { id: 9, x: '85%', y: '25%', size: 1.5, twinkle: '5.7s', delay: '2.1s' },
];

const PARTICLES = [
  { id: 1, left: '14%', top: '76%', size: 3, color: '#FFB020', duration: '11s', delay: '0s', drift: '18px', opacity: 0.72 },
  { id: 2, left: '24%', top: '66%', size: 2.5, color: '#FF8A00', duration: '14s', delay: '1.8s', drift: '-14px', opacity: 0.58 },
  { id: 3, left: '36%', top: '82%', size: 4, color: '#FFB020', duration: '12.5s', delay: '3.2s', drift: '22px', opacity: 0.76 },
  { id: 4, left: '48%', top: '70%', size: 2.5, color: '#FFF3C4', duration: '10s', delay: '0.9s', drift: '-10px', opacity: 0.55 },
  { id: 5, left: '56%', top: '60%', size: 3.5, color: '#FFB020', duration: '13s', delay: '4.4s', drift: '15px', opacity: 0.85 },
  { id: 6, left: '66%', top: '68%', size: 4.5, color: '#FF8A00', duration: '15s', delay: '2.1s', drift: '-20px', opacity: 0.8 },
  { id: 7, left: '75%', top: '53%', size: 3.5, color: '#FFF3C4', duration: '10.5s', delay: '5.2s', drift: '14px', opacity: 0.9 },
  { id: 8, left: '81%', top: '74%', size: 3, color: '#19C784', duration: '13.5s', delay: '1.1s', drift: '-16px', opacity: 0.68 },
  { id: 9, left: '88%', top: '62%', size: 3.5, color: '#FFB020', duration: '11.8s', delay: '3.9s', drift: '12px', opacity: 0.78 },
  { id: 10, left: '42%', top: '54%', size: 2.5, color: '#19C784', duration: '14.5s', delay: '6.1s', drift: '20px', opacity: 0.6 },
  { id: 11, left: '71%', top: '44%', size: 3, color: '#FFF3C4', duration: '9.5s', delay: '2.7s', drift: '-12px', opacity: 0.8 },
  { id: 12, left: '30%', top: '60%', size: 2.5, color: '#FFB020', duration: '12s', delay: '7.4s', drift: '16px', opacity: 0.58 },
  { id: 13, left: '61%', top: '84%', size: 3, color: '#19C784', duration: '13.2s', delay: '0.5s', drift: '14px', opacity: 0.62 },
  { id: 14, left: '92%', top: '78%', size: 3, color: '#FFB020', duration: '11.4s', delay: '4.8s', drift: '-18px', opacity: 0.68 },
];

const SolarLandscape = () => {
  const panels = useMemo(() => {
    const generated = [];

    ROW_CONFIGS.forEach((row, rowIdx) => {
      PANEL_COLUMNS.forEach(([u0, u1], colIdx) => {
        const bl = projectPoint(u0, row.tFront, 0);
        const br = projectPoint(u1, row.tFront, 0);
        const tr = projectPoint(u1, row.tBack, 58);
        const tl = projectPoint(u0, row.tBack, 58);

        const sbl = projectPoint(u0, row.tFront + 0.016, 0);
        const sbr = projectPoint(u1, row.tFront + 0.016, 0);
        const str = projectPoint(u1, row.tBack + 0.016, 0);
        const stl = projectPoint(u0, row.tBack + 0.016, 0);

        const v1Top = projectPoint(u0 + (u1 - u0) * 0.333, row.tBack, 58);
        const v1Bot = projectPoint(u0 + (u1 - u0) * 0.333, row.tFront, 0);
        const v2Top = projectPoint(u0 + (u1 - u0) * 0.666, row.tBack, 58);
        const v2Bot = projectPoint(u0 + (u1 - u0) * 0.666, row.tFront, 0);

        const h1Left = { x: (tl.x + bl.x) / 2, y: (tl.y + bl.y) / 2 };
        const h1Right = { x: (tr.x + br.x) / 2, y: (tr.y + br.y) / 2 };

        const distFromSun = Math.abs((u0 + u1) / 2 - VX);
        const rimAlpha = Math.max(0.35, Math.min(0.95, 0.96 - distFromSun / 1000));
        const isSunlit = distFromSun < 420;

        generated.push({
          key: `${rowIdx}-${colIdx}`,
          rowIdx,
          opacity: row.opacity,
          rimAlpha,
          isSunlit,
          points: `${tl.x.toFixed(1)},${tl.y.toFixed(1)} ${tr.x.toFixed(1)},${tr.y.toFixed(1)} ${br.x.toFixed(1)},${br.y.toFixed(1)} ${bl.x.toFixed(1)},${bl.y.toFixed(1)}`,
          shadowPoints: `${stl.x.toFixed(1)},${stl.y.toFixed(1)} ${str.x.toFixed(1)},${str.y.toFixed(1)} ${sbr.x.toFixed(1)},${sbr.y.toFixed(1)} ${sbl.x.toFixed(1)},${sbl.y.toFixed(1)}`,
          rim: { x1: tl.x, y1: tl.y, x2: tr.x, y2: tr.y },
          gridLines: [
            { x1: v1Top.x, y1: v1Top.y, x2: v1Bot.x, y2: v1Bot.y },
            { x1: v2Top.x, y1: v2Top.y, x2: v2Bot.x, y2: v2Bot.y },
            { x1: h1Left.x, y1: h1Left.y, x2: h1Right.x, y2: h1Right.y },
          ],
          strutLeft: { x1: tl.x + 2, y1: tl.y + 2, x2: stl.x + 2, y2: stl.y },
          strutRight: { x1: tr.x - 2, y1: tr.y + 2, x2: str.x - 2, y2: str.y },
        });
      });
    });

    return generated;
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
      {/* Layer 1: Deep Midnight Navy atmospheric sky & warm amber horizon glow */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #040A14 0%, #07111F 28%, #0B1929 47%, #291E16 54%, #081322 65%, #060E1A 100%)',
        }}
      />

      <div
        className="animate-solar-atmosphere absolute -inset-12 transition-transform duration-700 ease-out"
        style={{
          transform: 'translate3d(calc(var(--px, 0) * -6px), calc(var(--py, 0) * -6px), 0)',
          background:
            'radial-gradient(circle at 77% 50%, rgba(255, 160, 28, 0.34) 0%, rgba(255, 138, 0, 0.18) 28%, transparent 58%), radial-gradient(circle at 18% 18%, rgba(25, 199, 132, 0.08) 0%, transparent 40%), radial-gradient(circle at 84% 14%, rgba(56, 189, 248, 0.09) 0%, transparent 38%)',
        }}
      />

      {/* Subtle atmospheric stars in upper midnight sky */}
      <div
        className="absolute inset-x-0 top-0 h-[48%] transition-transform duration-700 ease-out"
        style={{
          transform: 'translate3d(calc(var(--px, 0) * -4px), calc(var(--py, 0) * -4px), 0)',
        }}
      >
        {STARS.map((star) => (
          <span
            key={star.id}
            className="animate-solar-star absolute rounded-full bg-amber-100/80"
            style={{
              left: star.x,
              top: star.y,
              width: `${star.size}px`,
              height: `${star.size}px`,
              '--twinkle': star.twinkle,
              '--delay': star.delay,
              boxShadow: '0 0 6px rgba(255, 224, 150, 0.65)',
            }}
          />
        ))}
      </div>

      {/* Layer 2: Rising Golden Sun & Volumetric Sunlight Rays */}
      <div
        className="absolute inset-0 transition-transform duration-700 ease-out"
        style={{
          transform: 'translate3d(calc(var(--px, 0) * -12px), calc(var(--py, 0) * -10px), 0)',
        }}
      >
        {/* Wide horizon solar bloom */}
        <div className="absolute left-[77.2%] top-[49%] -translate-x-1/2 -translate-y-1/2">
          <div
            className="animate-solar-corona h-[540px] w-[540px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255, 200, 82, 0.42) 0%, rgba(255, 138, 0, 0.22) 32%, rgba(255, 138, 0, 0.05) 60%, transparent 76%)',
              filter: 'blur(22px)',
            }}
          />
        </div>

        {/* Animated volumetric sunlight rays */}
        <div className="absolute left-[77.2%] top-[49.5%] -translate-x-1/2 -translate-y-1/2">
          <div
            className="animate-solar-rays h-[920px] w-[920px] mix-blend-screen"
            style={{
              background:
                'conic-gradient(from 195deg at 50% 50%, transparent 0deg, rgba(255, 186, 56, 0.22) 14deg, transparent 30deg, rgba(255, 138, 0, 0.16) 48deg, transparent 70deg, rgba(255, 210, 110, 0.22) 96deg, transparent 120deg, rgba(255, 176, 32, 0.15) 145deg, transparent 174deg, transparent 360deg)',
              filter: 'blur(18px)',
              maskImage: 'radial-gradient(circle at 50% 50%, black 10%, transparent 66%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 50%, black 10%, transparent 66%)',
            }}
          />
        </div>

        {/* Rising luminous solar orb */}
        <div className="absolute left-[77.2%] top-[49.5%] -translate-x-1/2 -translate-y-1/2">
          <div
            className="animate-solar-sunrise h-36 w-36 rounded-full"
            style={{
              background:
                'radial-gradient(circle at 46% 44%, #FFFDF2 0%, #FFE492 26%, #FFB020 62%, #FF8A00 100%)',
              boxShadow:
                '0 0 60px 18px rgba(255, 176, 32, 0.58), 0 0 135px 46px rgba(255, 138, 0, 0.30)',
            }}
          />
        </div>
      </div>

      {/* Layer 3: Architectural Horizon Skyline + Perspective Solar Rooftop Array */}
      <svg
        viewBox="0 0 900 1000"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full transition-transform duration-700 ease-out"
        style={{
          transform: 'translate3d(calc(var(--px, 0) * -20px), calc(var(--py, 0) * -14px), 0)',
        }}
      >
        <defs>
          <linearGradient id="horizonGlowStrip" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FFB020" stopOpacity="0" />
            <stop offset="42%" stopColor="#FFB020" stopOpacity="0.45" />
            <stop offset="77%" stopColor="#FFF0B3" stopOpacity="0.98" />
            <stop offset="94%" stopColor="#FF8A00" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#FF8A00" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="roofDeckGrad" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="#1B2233" />
            <stop offset="28%" stopColor="#0D1C2E" />
            <stop offset="100%" stopColor="#050C17" />
          </linearGradient>

          <linearGradient id="solarCellGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#173860" />
            <stop offset="52%" stopColor="#0D223E" />
            <stop offset="100%" stopColor="#081529" />
          </linearGradient>

          <linearGradient id="solarCellSunlitGrad" x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#274E78" />
            <stop offset="45%" stopColor="#153257" />
            <stop offset="100%" stopColor="#0B1D36" />
          </linearGradient>

          <linearGradient id="solarGlintSweep" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FFB020" stopOpacity="0" />
            <stop offset="30%" stopColor="#FFB020" stopOpacity="0.14" />
            <stop offset="50%" stopColor="#FFF8DB" stopOpacity="0.48" />
            <stop offset="70%" stopColor="#FF8A00" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#FF8A00" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="sunReflectionRoof" x1="77%" y1="0%" x2="45%" y2="100%">
            <stop offset="0%" stopColor="#FFB020" stopOpacity="0.34" />
            <stop offset="42%" stopColor="#FF8A00" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#07111F" stopOpacity="0" />
          </linearGradient>

          <clipPath id="solarArrayClip">
            {panels.map((panel) => (
              <polygon key={`clip-${panel.key}`} points={panel.points} />
            ))}
          </clipPath>
        </defs>

        {/* Distant commercial skyline silhouette along horizon y=538 */}
        <path
          d="M-40,538 L-40,516 L28,516 L28,504 L84,504 L84,520 L142,520 L142,498 L198,498 L198,514 L255,514 L255,524 L328,524 L328,508 L386,508 L386,521 L450,521 L450,510 L508,510 L508,526 L804,526 L804,510 L854,510 L854,519 L940,519 L940,538 Z"
          fill="#060F1D"
          opacity="0.86"
        />

        {/* Rooftop Deck Base */}
        <polygon points="-80,538 980,538 1180,1040 -260,1040" fill="url(#roofDeckGrad)" />
        <polygon points="-80,538 980,538 1180,1040 -260,1040" fill="url(#sunReflectionRoof)" />

        {/* Glowing warm horizon separation line */}
        <rect x="-40" y="536.5" width="980" height="3.5" fill="url(#horizonGlowStrip)" />

        {/* Perspective rooftop architectural expansion joints */}
        {ROOF_GRID_US.map((u) => (
          <line
            key={`grid-${u}`}
            x1={VX}
            y1={VY}
            x2={u}
            y2={GROUND_Y + 40}
            stroke="rgba(148, 163, 184, 0.09)"
            strokeWidth="1"
          />
        ))}

        {/* Horizontal perspective roof lines */}
        {[0.14, 0.25, 0.39, 0.59, 0.85].map((t) => {
          const y = VY + (GROUND_Y - VY) * t;
          return (
            <line
              key={`hgrid-${t}`}
              x1="-60"
              y1={y}
              x2="960"
              y2={y}
              stroke="rgba(148, 163, 184, 0.07)"
              strokeWidth="1"
            />
          );
        })}

        {/* Solar Panel Array Rows */}
        {panels.map((panel) => (
          <g key={panel.key} opacity={panel.opacity}>
            {/* Shadow on rooftop */}
            <polygon points={panel.shadowPoints} fill="rgba(2, 6, 14, 0.68)" />

            {/* Mounting struts */}
            {panel.rowIdx >= 2 && (
              <>
                <line
                  x1={panel.strutLeft.x1}
                  y1={panel.strutLeft.y1}
                  x2={panel.strutLeft.x2}
                  y2={panel.strutLeft.y2}
                  stroke="#1E293B"
                  strokeWidth="1.5"
                />
                <line
                  x1={panel.strutRight.x1}
                  y1={panel.strutRight.y1}
                  x2={panel.strutRight.x2}
                  y2={panel.strutRight.y2}
                  stroke="#1E293B"
                  strokeWidth="1.5"
                />
              </>
            )}

            {/* Photovoltaic glass face */}
            <polygon
              points={panel.points}
              fill={panel.isSunlit ? 'url(#solarCellSunlitGrad)' : 'url(#solarCellGrad)'}
              stroke="rgba(125, 211, 252, 0.2)"
              strokeWidth="1"
            />

            {/* Internal silicon sub-cell lines */}
            {panel.gridLines.map((line, i) => (
              <line
                key={i}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke="rgba(186, 230, 253, 0.16)"
                strokeWidth="0.8"
              />
            ))}

            {/* Warm golden rim reflection on sun-facing top edge */}
            <line
              x1={panel.rim.x1}
              y1={panel.rim.y1}
              x2={panel.rim.x2}
              y2={panel.rim.y2}
              stroke={`rgba(255, 176, 32, ${panel.rimAlpha.toFixed(2)})`}
              strokeWidth={panel.rowIdx >= 3 ? '1.8' : '1.2'}
            />
          </g>
        ))}

        {/* Animated specular sunlight reflection waves sweeping across solar panels */}
        <g clipPath="url(#solarArrayClip)">
          <rect
            x="-200"
            y="540"
            width="340"
            height="480"
            fill="url(#solarGlintSweep)"
            className="animate-solar-glint"
          />
          <rect
            x="-240"
            y="540"
            width="240"
            height="480"
            fill="url(#solarGlintSweep)"
            className="animate-solar-glint-delayed"
          />
        </g>

        {/* Subtle Energy-Green telemetry conduit pulse in foreground */}
        <path
          d="M -40,942 L 940,942"
          stroke="rgba(25, 199, 132, 0.18)"
          strokeWidth="1.5"
          fill="none"
        />
        <path
          d="M -40,942 L 940,942"
          stroke="#19C784"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
          className="animate-solar-energy-pulse"
        />
      </svg>

      {/* Layer 4: Subtle Floating Ambient Light Particles */}
      <div
        className="absolute inset-0 transition-transform duration-700 ease-out"
        style={{
          transform: 'translate3d(calc(var(--px, 0) * -16px), calc(var(--py, 0) * -16px), 0)',
        }}
      >
        {PARTICLES.map((particle) => (
          <span
            key={particle.id}
            className="animate-solar-particle absolute rounded-full"
            style={{
              left: particle.left,
              top: particle.top,
              width: `${particle.size}px`,
              height: `${particle.size}px`,
              backgroundColor: particle.color,
              boxShadow: `0 0 ${particle.size * 3.5}px ${particle.color}`,
              '--duration': particle.duration,
              '--delay': particle.delay,
              '--drift-x': particle.drift,
              '--particle-opacity': particle.opacity,
            }}
          />
        ))}
      </div>

      {/* Layer 5: Sculpted protective scrim for crisp left typography while keeping sun & solar panels radiant */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(7, 17, 31, 0.72) 0%, rgba(7, 17, 31, 0.34) 50%, rgba(7, 17, 31, 0.08) 100%), linear-gradient(180deg, rgba(7, 17, 31, 0.45) 0%, rgba(7, 17, 31, 0.04) 48%, rgba(7, 17, 31, 0.28) 100%)',
        }}
      />
    </div>
  );
};

export default SolarLandscape;
