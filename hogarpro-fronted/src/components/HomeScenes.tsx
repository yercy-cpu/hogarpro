import { useEffect, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n/I18n';
import { sceneSrcSet, servicePhoto, type PhotoScene } from '../lib/service-photos';

const intervalMs = 6000;
const motionQuery = '(prefers-reduced-motion: reduce)';
const desktopQuery = '(min-width: 851px)';
type Transition = { scene: PhotoScene; manual: boolean };

export function HomeScenes({ scenes, children, variant = 'public', enabled = true, className = '' }: {
  scenes: readonly PhotoScene[];
  children?: ReactNode;
  variant?: 'public' | 'client' | 'signin';
  enabled?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const [current, setCurrent] = useState<PhotoScene>(scenes[0] ?? 'gasfiteria');
  const [previous, setPrevious] = useState<PhotoScene>();
  const [next, setNext] = useState<Transition>();
  const [failedScenes, setFailedScenes] = useState<PhotoScene[]>([]);
  const [visible, setVisible] = useState(true);
  const [desktop, setDesktop] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const publicHero = variant === 'public';
  const photoVisible = variant !== 'signin' || desktop;
  const signIn = variant === 'signin';
  const canRotate = enabled && photoVisible && visible && !reducedMotion;
  const currentIndex = scenes.indexOf(current);
  const nextScene = [...scenes.slice(currentIndex + 1), ...scenes.slice(0, Math.max(0, currentIndex))]
    .find(scene => !failedScenes.includes(scene));

  useEffect(() => {
    const motion = window.matchMedia(motionQuery);
    const viewport = window.matchMedia(desktopQuery);
    const onMotion = () => setReducedMotion(motion.matches);
    const onViewport = () => setDesktop(viewport.matches);
    const onVisibility = () => setVisible(!document.hidden);
    onMotion();
    onViewport();
    onVisibility();
    motion.addEventListener('change', onMotion);
    viewport.addEventListener('change', onViewport);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      motion.removeEventListener('change', onMotion);
      viewport.removeEventListener('change', onViewport);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!scenes.length || scenes.includes(current)) return;
    setPrevious(undefined);
    setNext(undefined);
    setCurrent(scenes[0]);
  }, [current, scenes]);

  useEffect(() => {
    if (!canRotate || !nextScene || next) return;
    const timer = window.setTimeout(() => setNext({ scene: nextScene, manual: false }), intervalMs);
    return () => window.clearTimeout(timer);
  }, [canRotate, current, next, nextScene]);

  useEffect(() => {
    if (next && (!enabled || !photoVisible || (!next.manual && !canRotate))) setNext(undefined);
  }, [canRotate, enabled, next, photoVisible]);

  function select(scene: PhotoScene) {
    setNext(scene === current ? undefined : { scene, manual: true });
  }

  function show(transition: Transition) {
    if (!enabled || (!transition.manual && !canRotate)) return;
    setPrevious(current);
    setCurrent(transition.scene);
    setNext(undefined);
  }

  const frames = [...new Set([previous, current, next?.scene].filter((scene): scene is PhotoScene => Boolean(scene)))];
  const compactSizes = variant === 'client' ? '47vw' : '50vw';
  return <section className={publicHero ? 'hero home-hero home-public-hero home-scenes' : `home-scenes ${className}`} aria-label={t('home.scene.region')}
    data-scene={current} data-scene-changed={previous !== undefined}>
    {enabled && scenes.length > 0 && <div className={`home-scenes-media ${publicHero?'':'split-scenes-media'}`} aria-hidden="true">
      {frames.map(scene => <picture key={scene} data-photo={scene}
        className={scene === current ? 'scene-current' : scene === previous ? 'scene-previous' : undefined}>
        {variant !== 'signin' && <source media={publicHero ? '(max-width: 700px)' : '(max-width: 850px)'}
          srcSet={sceneSrcSet(scene, [480, 720])} sizes="calc(100vw - 64px)"/>}
        {!publicHero && <source media={desktopQuery} srcSet={sceneSrcSet(scene, [960, 1440])} sizes={compactSizes}/>}
        <img src={publicHero ? servicePhoto(scene, 960) : undefined} srcSet={publicHero ? sceneSrcSet(scene, [960, 1440]) : undefined} sizes={publicHero ? "100vw" : undefined}
        width="1440" height="960" alt="" decoding="async"
        fetchPriority={scene === scenes[0] && previous === undefined ? 'high' : 'auto'}
        ref={element => {
          if (element?.complete && element.naturalWidth && next?.scene === scene) show(next);
        }}
        onLoad={() => { if (next?.scene === scene) show(next); }}
        onError={() => {
          setFailedScenes(known => known.includes(scene) ? known : [...known, scene]);
          if (next?.scene === scene) setNext(undefined);
        }} /></picture>)}
    </div>}
    {publicHero ? <div className="home-search-intro">{children}</div> : children}
    {enabled && !signIn && scenes.length > 1 && (publicHero ? <div className="scene-controls" role="group" aria-label={t('home.scene.select')}>
      <div className="scene-options">
        {scenes.map(scene => <button key={scene} type="button" aria-pressed={current === scene} disabled={failedScenes.includes(scene)} onClick={() => select(scene)}>
          {t(`categories.${scene}.name`)}
        </button>)}
      </div>
    </div> : nextScene && <div className="scene-controls compact-scene-controls" role="group" aria-label={t('home.scene.select')}>
      <button type="button" className="scene-next" onClick={() => select(nextScene)} aria-label={t('home.scene.next')} title={t('home.scene.next')}><span>{t('home.scene.next')}</span><span aria-hidden="true">→</span></button>
    </div>)}
  </section>;
}
