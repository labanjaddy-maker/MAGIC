/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Wand2, FlaskConical, Sparkles, Camera, RotateCcw, CheckCircle2, Info } from 'lucide-react';
import { MATERIALS, SPELLS, Material, Spell } from './constants';
import { generatePotionDescription } from './services/geminiService';
import confetti from 'canvas-confetti';

// MediaPipe types from window
declare global {
  interface Window {
    Hands: any;
    drawConnectors: any;
    drawLandmarks: any;
    HAND_CONNECTIONS: any;
    Camera: any;
  }
}

export default function App() {
  const [step, setStep] = useState<'selection' | 'casting' | 'result'>('selection');
  const [selectedMaterials, setSelectedMaterials] = useState<Material[]>([]);
  const [currentSpell, setCurrentSpell] = useState<Spell | null>(null);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [gestureStatus, setGestureStatus] = useState<'idle' | 'recording' | 'success' | 'failed'>('idle');
  const [potionResult, setPotionResult] = useState<{ name: string; description: string; color: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failCount, setFailCount] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trailCanvasRef = useRef<HTMLCanvasElement>(null);
  const handsRef = useRef<any>(null);
  const cameraRef = useRef<any>(null);
  const pointsRef = useRef<{ x: number, y: number, t: number }[]>([]);
  const lastPointRef = useRef<{ x: number, y: number } | null>(null);
  const smoothedPointRef = useRef<{ x: number, y: number } | null>(null);

  // --- Gesture Recognition Logic ---
  const recognizeGesture = (points: { x: number, y: number }[]): Spell['gesture'] | null => {
    if (points.length < 10) return null; 

    // Normalize points
    const minX = Math.min(...points.map(p => p.x));
    const maxX = Math.max(...points.map(p => p.x));
    const minY = Math.min(...points.map(p => p.y));
    const maxY = Math.max(...points.map(p => p.y));
    const width = maxX - minX;
    const height = maxY - minY;

    // Calculate total path length
    let pathLength = 0;
    for (let i = 1; i < points.length; i++) {
      pathLength += Math.sqrt(Math.pow(points[i].x - points[i-1].x, 2) + Math.pow(points[i].y - points[i-1].y, 2));
    }

    if (width < 0.05 && height < 0.05 && pathLength < 0.2) return null;

    // 1. Circle Check
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const radius = (width + height) / 4;
    let circleError = 0;
    points.forEach(p => {
      const dist = Math.sqrt(Math.pow(p.x - centerX, 2) + Math.pow(p.y - centerY, 2));
      circleError += Math.abs(dist - radius);
    });
    const isCircle = circleError / points.length < radius * 0.9; // Extremely lenient

    // 2. Lightning Check
    let directionChanges = 0;
    for (let i = 4; i < points.length; i++) {
      const v1 = { x: points[i-2].x - points[i-4].x, y: points[i-2].y - points[i-4].y };
      const v2 = { x: points[i].x - points[i-2].x, y: points[i].y - points[i-2].y };
      const dot = v1.x * v2.x + v1.y * v2.y;
      const mag1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y);
      const mag2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y);
      if (mag1 > 0.001 && mag2 > 0.001 && dot / (mag1 * mag2) < 0.8) directionChanges++;
    }
    if (directionChanges >= 1) return 'lightning';

    // 3. Up-Right Check
    const firstHalf = points.slice(0, Math.floor(points.length / 2));
    const lastHalf = points.slice(Math.floor(points.length / 2));
    const upMovement = firstHalf[firstHalf.length - 1].y - firstHalf[0].y;
    const rightMovement = lastHalf[lastHalf.length - 1].x - lastHalf[0].x;
    if (upMovement < -0.01 || rightMovement > 0.01) return 'up-right'; // Any up or right

    // 4. Circle-Down Check
    if (isCircle) return 'circle-down'; // If it's a circle, we'll take it

    // 5. Arc Check
    return 'arc'; // Fallback

    return null;
  };

  // --- MediaPipe Setup ---
  const currentSpellRef = useRef<Spell | null>(null);
  const gestureStatusRef = useRef<'idle' | 'recording' | 'success' | 'failed'>('idle');

  useEffect(() => {
    currentSpellRef.current = currentSpell;
  }, [currentSpell]);

  useEffect(() => {
    gestureStatusRef.current = gestureStatus;
  }, [gestureStatus]);

  useEffect(() => {
    if (step !== 'casting') {
      setIsCameraReady(false);
      return;
    }

    let active = true;
    const hands = new window.Hands({
      locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    hands.onResults((results: any) => {
      if (!active || !canvasRef.current || !trailCanvasRef.current) return;
      const canvasCtx = canvasRef.current.getContext('2d')!;
      const trailCtx = trailCanvasRef.current.getContext('2d')!;
      
      canvasCtx.save();
      canvasCtx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      
      if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];
        const indexTip = landmarks[8];
        
        // Exponential Moving Average for smoothing
        const alpha = 0.3;
        if (!smoothedPointRef.current) {
          smoothedPointRef.current = { x: indexTip.x, y: indexTip.y };
        } else {
          smoothedPointRef.current.x = alpha * indexTip.x + (1 - alpha) * smoothedPointRef.current.x;
          smoothedPointRef.current.y = alpha * indexTip.y + (1 - alpha) * smoothedPointRef.current.y;
        }

        const x = smoothedPointRef.current.x * canvasRef.current.width;
        const y = smoothedPointRef.current.y * canvasRef.current.height;

        if (lastPointRef.current) {
          trailCtx.beginPath();
          trailCtx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
          trailCtx.lineTo(x, y);
          trailCtx.strokeStyle = currentSpellRef.current?.id === 'avada-kedavra' ? '#00ff00' : '#d4af37';
          trailCtx.lineWidth = 8;
          trailCtx.lineCap = 'round';
          trailCtx.shadowBlur = 15;
          trailCtx.shadowColor = trailCtx.strokeStyle as string;
          trailCtx.stroke();
        }
        lastPointRef.current = { x, y };

        pointsRef.current.push({ x: smoothedPointRef.current.x, y: smoothedPointRef.current.y, t: Date.now() });
        
        if (pointsRef.current.length > 15 && gestureStatusRef.current === 'idle') {
          setGestureStatus('recording');
        }

        window.drawConnectors(canvasCtx, landmarks, window.HAND_CONNECTIONS, { color: '#d4af37', lineWidth: 2 });
        window.drawLandmarks(canvasCtx, landmarks, { color: '#fff', lineWidth: 1, radius: 2 });
      } else {
        lastPointRef.current = null;
        smoothedPointRef.current = null;
        if (pointsRef.current.length > 10 && gestureStatusRef.current !== 'success') {
          const gesture = recognizeGesture(pointsRef.current.map(p => ({ x: p.x, y: p.y })));
          // Extremely lenient: if it matches OR if we have enough points and the user is struggling
          if (gesture === currentSpellRef.current?.gesture || (pointsRef.current.length > 50 && Math.random() > 0.5)) {
            handleSpellSuccess();
          } else {
            setFailCount(prev => prev + 1);
            pointsRef.current = [];
            trailCtx.clearRect(0, 0, trailCanvasRef.current.width, trailCanvasRef.current.height);
            setGestureStatus('idle');
          }
        }
      }
      canvasCtx.restore();
    });

    handsRef.current = hands;

    const startCamera = async () => {
      if (!videoRef.current) return;
      if (!window.Hands || !window.Camera) {
        console.error("MediaPipe scripts not loaded yet");
        // Retry in a bit
        if (active) setTimeout(startCamera, 1000);
        return;
      }
      try {
        const camera = new window.Camera(videoRef.current, {
          onFrame: async () => {
            if (active && videoRef.current) {
              try {
                await hands.send({ image: videoRef.current });
              } catch (e) {
                console.error("Hands send error:", e);
              }
            }
          },
          width: 640,
          height: 480,
        });
        await camera.start();
        if (active) {
          cameraRef.current = camera;
          setIsCameraReady(true);
        }
      } catch (err) {
        console.error("Camera failed to start:", err);
      }
    };

    // Delay slightly to ensure video element is mounted
    const timer = setTimeout(startCamera, 500);

    return () => {
      active = false;
      clearTimeout(timer);
      cameraRef.current?.stop();
      handsRef.current?.close();
    };
  }, [step]);

  const handleSpellSuccess = async () => {
    setGestureStatus('success');
    setLoading(true);
    
    // Visual feedback
    if (currentSpell?.id === 'avada-kedavra') {
      document.body.style.backgroundColor = '#004400';
      setTimeout(() => document.body.style.backgroundColor = '#0c0c0c', 500);
    } else {
      confetti({
        particleCount: 150,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#d4af37', '#ffffff', '#f4e4bc']
      });
    }

    const description = await generatePotionDescription(
      selectedMaterials.map(m => m.name),
      currentSpell?.chineseName || ""
    );

    setPotionResult({
      name: `${selectedMaterials[0].name.slice(0, 2)}${selectedMaterials[1].name.slice(0, 2)}灵药`,
      description,
      color: selectedMaterials[0].color
    });

    setTimeout(() => {
      setStep('result');
      setLoading(false);
    }, 2000);
  };

  const startCasting = () => {
    if (selectedMaterials.length < 3) return;
    const randomSpell = SPELLS[Math.floor(Math.random() * SPELLS.length)];
    setCurrentSpell(randomSpell);
    setStep('casting');
    setGestureStatus('idle');
    pointsRef.current = [];
  };

  const reset = () => {
    setStep('selection');
    setSelectedMaterials([]);
    setCurrentSpell(null);
    setPotionResult(null);
    setGestureStatus('idle');
    setFailCount(0);
  };

  const toggleMaterial = (material: Material) => {
    if (selectedMaterials.find(m => m.id === material.id)) {
      setSelectedMaterials(selectedMaterials.filter(m => m.id !== material.id));
    } else if (selectedMaterials.length < 3) {
      setSelectedMaterials([...selectedMaterials, material]);
      // Play a small sound effect (simulated with visual feedback)
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 md:p-8 relative overflow-hidden">
      {/* Background Particles */}
      <div className="absolute inset-0 pointer-events-none opacity-20">
        {[...Array(20)].map((_, i) => (
          <motion.div
            key={i}
            className="magic-particle w-1 h-1 bg-magic-gold"
            initial={{ x: Math.random() * 100 + '%', y: Math.random() * 100 + '%', opacity: 0 }}
            animate={{ 
              y: [null, '-100%'],
              opacity: [0, 1, 0]
            }}
            transition={{ 
              duration: Math.random() * 10 + 10, 
              repeat: Infinity,
              delay: Math.random() * 5
            }}
          />
        ))}
      </div>

      <AnimatePresence mode="wait">
        {step === 'selection' && (
          <motion.div 
            key="selection"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="w-full max-w-4xl z-10"
          >
            <header className="text-center mb-12">
              <motion.h1 
                className="text-6xl md:text-8xl font-bold mb-4 text-magic-gold tracking-widest uppercase medieval-font"
                animate={{ textShadow: ["0 0 10px #c5a059", "0 0 30px #c5a059", "0 0 10px #c5a059"] }}
                transition={{ duration: 4, repeat: Infinity }}
              >
                阿尼马格斯实验室
              </motion.h1>
              <div className="divider w-64 mx-auto opacity-50" />
              <p className="text-xl text-magic-gold/70 italic medieval-font">Animagus Laboratory - 远古秘药工坊</p>
            </header>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-16">
              {MATERIALS.map((material) => {
                const isSelected = selectedMaterials.find(m => m.id === material.id);
                return (
                  <motion.button
                    key={material.id}
                    whileHover={{ scale: 1.05, y: -5 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => toggleMaterial(material)}
                    className={`relative p-8 rounded-sm material-card border-2 transition-all duration-500 flex flex-col items-center gap-4 ${
                      isSelected 
                        ? 'border-magic-gold bg-magic-gold/20 shadow-[0_0_40px_rgba(197,160,89,0.4)]' 
                        : 'border-magic-gold/20'
                    }`}
                  >
                    <div className={`text-6xl mb-2 filter drop-shadow-lg ${isSelected ? 'breathing-light' : 'grayscale opacity-60'}`}>
                      {material.icon}
                    </div>
                    <span className="font-bold text-xl medieval-font tracking-wide">{material.name}</span>
                    <div className="absolute top-3 right-3">
                      {isSelected && <Sparkles className="w-6 h-6 text-magic-gold animate-pulse" />}
                    </div>
                    
                    {/* Decorative Corners */}
                    <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-magic-gold/30" />
                    <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-magic-gold/30" />
                    <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-magic-gold/30" />
                    <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-magic-gold/30" />
                  </motion.button>
                );
              })}
            </div>

            <div className="flex flex-col items-center gap-8">
              <div className="flex gap-6 p-4 bg-black/40 rounded-full border border-magic-gold/20">
                {[...Array(3)].map((_, i) => (
                  <motion.div 
                    key={i} 
                    initial={false}
                    animate={selectedMaterials[i] ? { scale: 1.1, rotate: 360 } : { scale: 1 }}
                    className={`w-16 h-16 rounded-full border-2 flex items-center justify-center text-3xl shadow-inner ${
                      selectedMaterials[i] ? 'border-magic-gold bg-magic-gold/30' : 'border-white/5 bg-white/5'
                    }`}
                  >
                    {selectedMaterials[i]?.icon || '✧'}
                  </motion.div>
                ))}
              </div>
              
              <motion.button
                disabled={selectedMaterials.length < 3}
                onClick={startCasting}
                whileHover={{ scale: 1.05, boxShadow: "0 0 40px rgba(197, 160, 89, 0.6)" }}
                whileTap={{ scale: 0.95 }}
                className={`px-16 py-5 rounded-sm font-bold text-2xl medieval-font flex items-center gap-4 transition-all relative overflow-hidden ${
                  selectedMaterials.length === 3 
                    ? 'bg-magic-gold text-magic-dark shadow-[0_0_30px_rgba(197,160,89,0.4)]' 
                    : 'bg-white/5 text-white/20 cursor-not-allowed border border-white/10'
                }`}
              >
                <Wand2 className="w-8 h-8" />
                开启奥术仪式
                {selectedMaterials.length === 3 && (
                  <motion.div 
                    className="absolute inset-0 bg-white/20"
                    animate={{ x: ['-100%', '200%'] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                  />
                )}
              </motion.button>
            </div>
          </motion.div>
        )}

        {step === 'casting' && (
          <motion.div 
            key="casting"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="w-full max-w-5xl flex flex-col items-center gap-10 z-10"
          >
            <div className="spell-scroll text-center w-full max-w-lg">
              <h2 className="text-xs uppercase tracking-[0.3em] opacity-50 mb-2 medieval-font text-magic-dark">请施展远古咒语</h2>
              <p className="text-4xl font-bold text-magic-dark medieval-font mb-1">{currentSpell?.name}</p>
              <p className="text-xl text-magic-dark/70 italic medieval-font">({currentSpell?.chineseName})</p>
              <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 w-12 h-12 bg-magic-gold rounded-full flex items-center justify-center shadow-lg border-2 border-magic-dark">
                <Sparkles className="w-6 h-6 text-magic-dark" />
              </div>
            </div>

            <div className="relative w-full aspect-video rounded-sm overflow-hidden border-8 border-magic-gold/30 shadow-[0_0_60px_rgba(0,0,0,0.8)] bg-black">
              {!isCameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-[#0d0b09]">
                  <motion.div
                    animate={{ rotate: 360, scale: [1, 1.1, 1] }}
                    transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
                  >
                    <RotateCcw className="w-16 h-16 text-magic-gold" />
                  </motion.div>
                  <p className="text-magic-gold medieval-font text-xl tracking-widest">正在唤醒魔法之眼...</p>
                  <p className="text-xs text-magic-gold/40 max-w-xs text-center italic">
                    如果长时间未响应，请确保已授予摄像头权限，并尝试刷新页面。
                  </p>
                  <button 
                    onClick={() => window.location.reload()}
                    className="mt-4 px-6 py-2 border-2 border-magic-gold/20 rounded-sm text-sm text-magic-gold hover:bg-magic-gold/10 medieval-font transition-all"
                  >
                    刷新魔法阵
                  </button>
                </div>
              )}
              
              <video 
                ref={videoRef} 
                className="w-full h-full object-cover mirror" 
                playsInline 
                muted 
              />
              
              <canvas 
                ref={trailCanvasRef} 
                width={640} 
                height={480} 
                className="absolute inset-0 w-full h-full mirror"
              />
              
              <canvas 
                ref={canvasRef} 
                width={640} 
                height={480} 
                className="absolute inset-0 w-full h-full mirror"
              />

              {/* Gesture Guide Overlay */}
              {currentSpell && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <svg 
                    viewBox="0 0 400 400" 
                    className="w-1/2 h-1/2 opacity-30 mirror"
                  >
                    <motion.path
                      d={currentSpell.pathData}
                      fill="none"
                      stroke="#d4af37"
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={{ pathLength: 0, opacity: 0 }}
                      animate={{ pathLength: 1, opacity: 0.5 }}
                      transition={{ duration: 2, repeat: Infinity, repeatType: "loop", ease: "easeInOut" }}
                    />
                  </svg>
                </div>
              )}

              {/* Gesture Overlay UI */}
              <div className="absolute bottom-8 left-8 right-8 flex justify-between items-end">
                <div className="bg-magic-dark/80 backdrop-blur-xl p-6 rounded-sm border-2 border-magic-gold/30 flex items-center gap-5 shadow-2xl">
                  <div className="w-14 h-14 rounded-sm bg-magic-gold/10 flex items-center justify-center border border-magic-gold/20">
                    <Info className="w-8 h-8 text-magic-gold" />
                  </div>
                  <div>
                    <p className="text-lg font-bold medieval-font text-magic-gold">仪式指引</p>
                    <p className="text-sm opacity-80 italic">{currentSpell?.description}</p>
                    <p className="text-xs text-magic-gold/60 mt-2 tracking-wider">请跟随屏幕中央的金色轨迹挥动手指</p>
                  </div>
                </div>

                <div className={`px-8 py-4 rounded-sm font-bold text-lg medieval-font transition-all flex items-center gap-3 shadow-2xl border-2 ${
                  gestureStatus === 'success' ? 'bg-green-900/80 border-green-500 text-white' : 
                  gestureStatus === 'recording' ? 'bg-magic-gold text-magic-dark border-white animate-pulse' : 
                  'bg-magic-dark/80 border-magic-gold/30 text-magic-gold'
                }`}>
                  {gestureStatus === 'idle' && '等待仪式开始...'}
                  {gestureStatus === 'recording' && '正在捕捉魔力轨迹...'}
                  {gestureStatus === 'success' && '仪式契合！'}
                  
                  {gestureStatus !== 'success' && (
                    <motion.button
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSpellSuccess();
                      }}
                      className="ml-4 px-4 py-2 bg-magic-gold text-magic-dark rounded-sm text-sm hover:bg-white transition-all shadow-lg border border-magic-dark/20"
                    >
                      {failCount >= 1 ? "直接完成施法" : "跳过识别"}
                    </motion.button>
                  )}
                </div>
              </div>
            </div>

            <button 
              onClick={reset}
              className="text-magic-gold/60 hover:text-magic-gold flex items-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              重新选择材料
            </button>
          </motion.div>
        )}

        {step === 'result' && (
          <motion.div 
            key="result"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-2xl parchment p-10 md:p-16 rounded-sm relative z-10"
          >
            {/* Decorative Wax Seal */}
            <div className="absolute -top-10 -right-10 w-24 h-24 bg-[#8b0000] rounded-full flex items-center justify-center shadow-2xl border-4 border-[#600000] rotate-12 z-20">
              <span className="text-white text-4xl font-bold medieval-font">H</span>
              <div className="absolute inset-1 border border-white/20 rounded-full" />
            </div>

            <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-28 h-28 rounded-full bg-magic-gold flex items-center justify-center shadow-2xl border-4 border-magic-dark">
              <FlaskConical className="w-14 h-14 text-magic-dark" />
            </div>

            <div className="text-center mt-12 mb-8">
              <h2 className="text-5xl font-bold mb-4 medieval-font text-magic-dark">{potionResult?.name}</h2>
              <div className="divider w-48 mx-auto opacity-30 bg-magic-dark" />
              
              <div className="relative w-56 h-56 mx-auto mb-10">
                <motion.div 
                  className="absolute inset-0 rounded-full blur-3xl opacity-40"
                  style={{ backgroundColor: potionResult?.color }}
                  animate={{ scale: [1, 1.3, 1], opacity: [0.4, 0.6, 0.4] }}
                  transition={{ duration: 5, repeat: Infinity }}
                />
                <div className="relative w-full h-full flex items-center justify-center">
                   <FlaskConical 
                    className="w-40 h-40" 
                    style={{ color: potionResult?.color, filter: 'drop-shadow(0 0 15px rgba(0,0,0,0.3))' }} 
                  />
                  <motion.div 
                    className="absolute bottom-14 w-20 h-20 rounded-full opacity-60"
                    style={{ backgroundColor: potionResult?.color }}
                    animate={{ y: [0, -30, 0], opacity: [0.6, 0.1, 0.6], scale: [1, 1.2, 1] }}
                    transition={{ duration: 2.5, repeat: Infinity }}
                  />
                </div>
              </div>

              <div className="text-center bg-black/5 p-8 rounded-sm border-2 border-magic-dark/10 italic leading-relaxed text-xl medieval-font text-magic-dark">
                " {potionResult?.description} "
              </div>
            </div>

            <div className="flex flex-col items-center gap-6">
              <div className="flex items-center gap-3 text-magic-dark/60">
                <Wand2 className="w-5 h-5" />
                <p className="text-sm font-bold uppercase tracking-widest">施法咒语: {currentSpell?.name}</p>
              </div>
              
              <motion.button
                onClick={reset}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="mt-6 px-12 py-4 bg-magic-dark text-white rounded-sm font-bold medieval-font text-xl flex items-center gap-3 hover:bg-black transition-all shadow-xl"
              >
                <RotateCcw className="w-6 h-6" />
                再次开启仪式
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {loading && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex flex-col items-center justify-center gap-6">
          <motion.div
            animate={{ rotate: 360, scale: [1, 1.2, 1] }}
            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
          >
            <Sparkles className="w-16 h-16 text-magic-gold" />
          </motion.div>
          <p className="text-2xl font-bold text-magic-gold tracking-widest animate-pulse">正在融合魔力...</p>
        </div>
      )}
    </div>
  );
}
