import React, { useEffect, useMemo, useState } from 'react';
import { Box } from '@mui/material';
import { keyframes } from '@mui/system';
import useFestive from '../../hooks/useFestive';

// Neige legere : quelques flocons pendant ~9 s, une fois par jour, sans
// bloquer les clics. Rien si l'utilisateur prefere moins d'animations.

const DAY_KEY = 'procura_snow_day';
const tomber = keyframes`
  0%   { transform: translate3d(0, -10vh, 0); opacity: 0; }
  10%  { opacity: 0.9; }
  100% { transform: translate3d(var(--dx), 105vh, 0); opacity: 0; }
`;

export default function Snowfall() {
  const season = useFestive();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!season) { setShow(false); return undefined; }
    let reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* ignore */ }
    if (reduce) return undefined;
    const today = new Date().toDateString();
    try {
      if (localStorage.getItem(DAY_KEY) === today) return undefined;
      localStorage.setItem(DAY_KEY, today);
    } catch { /* ignore */ }
    setShow(true);
    const timer = setTimeout(() => setShow(false), 9500);
    return () => clearTimeout(timer);
  }, [season]);

  const flakes = useMemo(() => Array.from({ length: 28 }, (_, i) => ({
    left: (i * 37) % 100,
    size: 4 + ((i * 7) % 5),
    delay: (i % 10) * 0.45,
    duration: 5.5 + ((i * 3) % 4),
    dx: `${((i % 5) - 2) * 18}px`,
  })), []);

  if (!show) return null;
  return (
    <Box aria-hidden sx={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 1500, overflow: 'hidden' }}>
      {flakes.map((f, i) => (
        <Box
          key={i}
          sx={{
            position: 'absolute',
            top: 0,
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            borderRadius: '50%',
            bgcolor: '#cfe0f4',
            boxShadow: '0 0 3px rgba(90, 130, 190, 0.55)',
            '--dx': f.dx,
            animation: `${tomber} ${f.duration}s linear ${f.delay}s 1 both`,
          }}
        />
      ))}
    </Box>
  );
}
