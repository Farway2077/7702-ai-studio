import { useEffect, useRef, useState } from 'react';

export default function MouseGlow() {
  const [pos, setPos] = useState({ x: -200, y: -200 });
  const [visible, setVisible] = useState(false);
  const rafRef = useRef<number>(0);
  const targetRef = useRef({ x: -200, y: -200 });

  useEffect(() => {
    let active = false;
    const handleMove = (e: MouseEvent) => {
      targetRef.current = { x: e.clientX, y: e.clientY };
      if (!active) {
        active = true;
        setVisible(true);
      }
    };
    const handleLeave = () => {
      setVisible(false);
      active = false;
    };

    const animate = () => {
      setPos((prev) => ({
        x: prev.x + (targetRef.current.x - prev.x) * 0.12,
        y: prev.y + (targetRef.current.y - prev.y) * 0.12,
      }));
      rafRef.current = requestAnimationFrame(animate);
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    window.addEventListener('mouseleave', handleLeave);
    rafRef.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseleave', handleLeave);
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div
      className="fixed pointer-events-none transition-opacity duration-500"
      style={{
        left: pos.x,
        top: pos.y,
        width: 520,
        height: 520,
        transform: 'translate(-50%, -50%)',
        opacity: visible ? 0.35 : 0,
        background:
          'radial-gradient(circle, rgba(34,211,238,0.16) 0%, rgba(167,139,250,0.08) 35%, transparent 70%)',
        filter: 'blur(40px)',
        zIndex: 2,
        mixBlendMode: 'screen',
      }}
    />
  );
}
