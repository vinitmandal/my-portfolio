import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import { getPublicFileUrl } from '../services/api';
import './AchievementMomentsCarousel.css';

const AUTOPLAY_INTERVAL = 5500;
const DEFAULT_ASPECT_RATIO = 4 / 3;

function optimizedImageUrl(source, width) {
  const imageUrl = new URL(getPublicFileUrl(source));

  if (imageUrl.hostname.endsWith('cloudinary.com')) {
    imageUrl.pathname = imageUrl.pathname.replace(
      '/upload/',
      `/upload/f_auto,q_auto,w_${width},c_limit/`
    );
  }

  return imageUrl.href;
}

function getSlideKey(slide) {
  return slide.id || slide.image_url;
}

function getImagePresentation(width, height) {
  const aspectRatio = width / height;
  const aspect = aspectRatio < 0.85
    ? 'portrait'
    : aspectRatio <= 1.15
      ? 'square'
      : 'landscape';

  return { aspect, aspectRatio };
}

function fitFrame(aspectRatio, maxWidth, maxHeight) {
  const width = Math.min(maxWidth, maxHeight * aspectRatio);
  return { width, height: width / aspectRatio };
}

function getFrameBounds(trackWidth) {
  if (trackWidth <= 560) {
    const gap = 6;
    const previewWidth = Math.min(64, Math.max(40, trackWidth * 0.16));
    return {
      activeWidth: Math.max(1, trackWidth - previewWidth * 2 - gap * 2 - 12),
      activeHeight: Math.min(300, trackWidth * 0.8),
      previewWidth,
      previewHeight: Math.min(180, trackWidth * 0.46),
      gap,
    };
  }

  if (trackWidth <= 900) {
    const gap = 10;
    const previewWidth = Math.min(110, trackWidth * 0.15);
    return {
      activeWidth: Math.max(1, Math.min(640, trackWidth - previewWidth * 2 - gap * 2 - 16)),
      activeHeight: 360,
      previewWidth,
      previewHeight: 220,
      gap,
    };
  }

  return {
    activeWidth: 760,
    activeHeight: 430,
    previewWidth: 150,
    previewHeight: 300,
    gap: 12,
  };
}

function getCarouselLayout(visibleSlides, activeSlide, imagePresentations, trackWidth) {
  const bounds = getFrameBounds(trackWidth);
  if (!activeSlide) {
    return { cardSizes: [], gap: bounds.gap, height: 0 };
  }

  const cardSizes = visibleSlides.map(({ slide }) => {
    const isActive = slide.id === activeSlide.id;
    const aspectRatio = imagePresentations[getSlideKey(slide)]?.aspectRatio || DEFAULT_ASPECT_RATIO;
    return {
      ...fitFrame(
        aspectRatio,
        isActive ? bounds.activeWidth : bounds.previewWidth,
        isActive ? bounds.activeHeight : bounds.previewHeight
      ),
      isActive,
    };
  });
  const totalCardWidth = cardSizes.reduce((total, size) => total + size.width, 0);
  const totalGaps = bounds.gap * Math.max(cardSizes.length - 1, 0);
  const availableWidth = Math.max(trackWidth - totalGaps, 1);
  const scale = totalCardWidth > availableWidth ? availableWidth / totalCardWidth : 1;
  const scaledCardSizes = cardSizes.map(({ width, height, isActive }) => ({
    width: width * scale,
    height: height * scale,
    isActive,
  }));

  return {
    cardSizes: scaledCardSizes,
    gap: bounds.gap,
    height: Math.max(0, ...scaledCardSizes.map(({ height }) => height)),
  };
}

function AchievementImage({ slide, width, loading, onDimensionsLoaded, isViewer = false }) {
  const src = optimizedImageUrl(slide.image_url, width);
  const [loadedImage, setLoadedImage] = useState(null);
  const imageInfo = loadedImage?.src === src ? loadedImage : null;
  const isFailed = imageInfo?.status === 'failed';
  const viewerClass = isViewer ? ' is-viewer' : '';

  return (
    <span
      aria-busy={!imageInfo}
      className={`achievement-image-frame${viewerClass}${isFailed ? ' is-failed' : ''}`}
      data-aspect={imageInfo?.aspect || 'unknown'}
      data-aspect-ratio={imageInfo?.aspectRatio}
    >
      <img
        alt={isFailed ? '' : slide.title}
        className="achievement-image-foreground"
        decoding="async"
        fetchPriority={loading === 'eager' ? 'high' : 'auto'}
        loading={loading}
        onError={(event) => {
          if (event.currentTarget.currentSrc === src) {
            setLoadedImage({ src, status: 'failed' });
          }
        }}
        onLoad={(event) => {
          const image = event.currentTarget;
          if (image.currentSrc !== src) return;
          if (!image.naturalWidth || !image.naturalHeight) {
            setLoadedImage({ src, status: 'failed' });
            return;
          }
          const presentation = getImagePresentation(image.naturalWidth, image.naturalHeight);
          setLoadedImage({
            src,
            status: 'loaded',
            ...presentation,
          });
          onDimensionsLoaded?.(getSlideKey(slide), presentation);
        }}
        src={src}
      />
      {isFailed ? (
        <span
          aria-label={`${slide.title}: image unavailable`}
          className="achievement-image-fallback"
          role={isViewer ? 'img' : undefined}
        >
          Image unavailable
        </span>
      ) : null}
    </span>
  );
}

function getVisibleSlides(slides, activeIndex) {
  if (slides.length <= 1) return [{ slide: slides[0], offset: 0 }];

  const offsets = slides.length === 2
    ? (activeIndex === 0 ? [0, 1] : [-1, 0])
    : [-1, 0, 1];

  return offsets.map((offset) => ({
    slide: slides[(activeIndex + offset + slides.length) % slides.length],
    offset,
  }));
}

function formatMomentDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function AchievementMomentsCarousel({ achievements = [] }) {
  const slides = useMemo(
    () => achievements.filter((item) => typeof item.image_url === 'string' && item.image_url.trim()),
    [achievements]
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [imagePresentations, setImagePresentations] = useState({});
  const [trackWidth, setTrackWidth] = useState(() => (
    typeof window === 'undefined' ? 1100 : Math.min(window.innerWidth, 1100)
  ));
  const trackRef = useRef(null);
  const pointerStart = useRef(null);
  const ignoreClick = useRef(false);
  const reduceMotion = useReducedMotion();
  const currentIndex = slides.length ? activeIndex % slides.length : 0;
  const activeSlide = slides[currentIndex];
  const visibleSlides = getVisibleSlides(slides, currentIndex);
  const carouselLayout = getCarouselLayout(
    visibleSlides,
    activeSlide,
    imagePresentations,
    trackWidth
  );
  const rememberImageDimensions = useCallback((imageKey, presentation) => {
    setImagePresentations((current) => {
      if (current[imageKey]?.aspectRatio === presentation.aspectRatio) return current;
      return { ...current, [imageKey]: presentation };
    });
  }, []);
  const moveBy = useCallback((amount) => {
    setActiveIndex((index) => (
      slides.length ? (index + amount + slides.length) % slides.length : 0
    ));
  }, [slides.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;

    const updateWidth = (width) => {
      if (width > 0) {
        setTrackWidth((current) => (
          Math.abs(current - width) < 0.5 ? current : width
        ));
      }
    };

    if (window.ResizeObserver) {
      const observer = new window.ResizeObserver(([entry]) => {
        updateWidth(entry.contentRect.width);
      });
      observer.observe(track);
      return () => observer.disconnect();
    }

    const handleResize = () => updateWidth(track.getBoundingClientRect().width);
    const initialMeasure = window.requestAnimationFrame(handleResize);
    window.addEventListener('resize', handleResize);
    return () => {
      window.cancelAnimationFrame(initialMeasure);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    if (!isPlaying || slides.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % slides.length);
    }, AUTOPLAY_INTERVAL);
    return () => window.clearInterval(timer);
  }, [isPlaying, slides.length]);

  useEffect(() => {
    if (slides.length < 2) return undefined;
    const nextSlide = slides[(currentIndex + 1) % slides.length];
    const preloadedImage = new window.Image();
    preloadedImage.src = optimizedImageUrl(nextSlide.image_url, 1200);
    return () => {
      preloadedImage.src = '';
    };
  }, [currentIndex, slides]);

  useEffect(() => {
    if (!isViewerOpen) return undefined;
    const handleEscape = (event) => {
      if (event.key === 'Escape') setIsViewerOpen(false);
      if (event.key === 'ArrowLeft') moveBy(-1);
      if (event.key === 'ArrowRight') moveBy(1);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isViewerOpen, moveBy]);

  if (!slides.length) return null;

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveBy(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveBy(1);
    }
  };

  const handlePointerDown = (event) => {
    if (event.pointerType === 'mouse') return;
    pointerStart.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerUp = (event) => {
    if (pointerStart.current === null) return;
    const distance = event.clientX - pointerStart.current;
    pointerStart.current = null;
    if (Math.abs(distance) < 48) return;
    ignoreClick.current = true;
    moveBy(distance < 0 ? 1 : -1);
  };

  const transition = reduceMotion
    ? { duration: 0 }
    : {
      layout: { duration: 0.62, ease: [0.22, 1, 0.36, 1] },
      width: { duration: 0.62, ease: [0.22, 1, 0.36, 1] },
      height: { duration: 0.62, ease: [0.22, 1, 0.36, 1] },
      scale: { duration: 0.62, ease: [0.22, 1, 0.36, 1] },
      opacity: { duration: 0.35 },
    };

  return (
    <div
      className="achievement-moments"
      aria-label="Achievement moments carousel"
      onKeyDown={handleKeyDown}
      role="region"
      tabIndex={0}
    >
      <div
        ref={trackRef}
        className="achievement-moments-track"
        style={{ gap: `${carouselLayout.gap}px`, height: `${carouselLayout.height}px` }}
        onPointerCancel={() => { pointerStart.current = null; }}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        {visibleSlides.map(({ slide, offset }, index) => {
          const isActive = slide.id === activeSlide.id;
          const imageKey = getSlideKey(slide);
          const aspectRatio = imagePresentations[imageKey]?.aspectRatio || DEFAULT_ASPECT_RATIO;
          const imageWidth = isActive ? 1000 : 320;
          const cardSize = carouselLayout.cardSizes[index];
          return (
            <motion.button
              animate={{
                width: cardSize.width,
                height: cardSize.height,
                scale: isActive ? 1 : 0.92,
                opacity: isActive ? 1 : 0.66,
              }}
              aria-current={isActive ? 'true' : undefined}
              aria-label={`Show ${slide.title}${slide.organization ? `, ${slide.organization}` : ''}`}
              className={`achievement-moments-card${isActive ? ' is-active' : ''}${Math.abs(offset) === 2 ? ' is-far-preview' : ''}`}
              initial={false}
              key={slide.id || slide.title}
              layout="position"
              onClick={() => {
                if (ignoreClick.current) {
                  ignoreClick.current = false;
                  return;
                }
                if (isActive) {
                  setIsViewerOpen(true);
                } else {
                  setActiveIndex(slides.indexOf(slide));
                }
              }}
              style={{ order: offset, aspectRatio: `${aspectRatio} / 1` }}
              transition={transition}
              type="button"
            >
              <AchievementImage
                loading={isActive ? 'eager' : 'lazy'}
                onDimensionsLoaded={rememberImageDimensions}
                slide={slide}
                width={imageWidth}
              />
            </motion.button>
          );
        })}
      </div>

      <div className="achievement-moments-caption" aria-live="polite">
        <div className="achievement-moments-copy">
          <p className="achievement-moments-eyebrow">
            {activeSlide.organization || activeSlide.category || 'Achievement'}
          </p>
          <h3>{activeSlide.title}</h3>
          {activeSlide.description ? <p>{activeSlide.description}</p> : null}
          {activeSlide.date ? <time dateTime={String(activeSlide.date).slice(0, 10)}>{formatMomentDate(activeSlide.date)}</time> : null}
        </div>

        <div className="achievement-moments-controls" aria-label="Carousel controls">
          <span className="achievement-moments-count">
            {String(currentIndex + 1).padStart(2, '0')} <span>/</span> {String(slides.length).padStart(2, '0')}
          </span>
          {slides.length > 1 ? (
            <>
              <button
                type="button"
                aria-label="Previous achievement"
                onClick={() => moveBy(-1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                aria-label={isPlaying ? 'Pause automatic sliding' : 'Resume automatic sliding'}
                onClick={() => setIsPlaying((playing) => !playing)}
              >
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button
                type="button"
                aria-label="Next achievement"
                onClick={() => moveBy(1)}
              >
                <ChevronRight size={18} />
              </button>
            </>
          ) : null}
        </div>
      </div>

      {slides.length > 1 ? (
        <div className="achievement-moments-indicators" aria-label="Choose achievement moment">
          {slides.map((slide, index) => (
            <button
              aria-label={`Show moment ${index + 1}: ${slide.title}`}
              aria-current={index === currentIndex ? 'true' : undefined}
              className={index === currentIndex ? 'is-active' : ''}
              key={slide.id || `${slide.title}-${index}`}
              onClick={() => setActiveIndex(index)}
              type="button"
            />
          ))}
        </div>
      ) : null}

      {isViewerOpen ? (
        <div
          aria-label="Full-screen achievement photograph"
          aria-modal="true"
          className="achievement-moments-viewer"
          role="dialog"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setIsViewerOpen(false);
          }}
        >
          <button
            aria-label="Close full-screen image"
            className="achievement-moments-viewer-close"
            onClick={() => setIsViewerOpen(false)}
            type="button"
          >
            <X size={20} />
          </button>
          {slides.length > 1 ? (
            <button
              aria-label="Previous achievement photograph"
              className="achievement-moments-viewer-nav is-prev"
              onClick={() => moveBy(-1)}
              type="button"
            >
              <ChevronLeft size={24} />
            </button>
          ) : null}
          <AchievementImage
            isViewer
            loading="eager"
            onDimensionsLoaded={rememberImageDimensions}
            slide={activeSlide}
            width={1800}
          />
          {slides.length > 1 ? (
            <button
              aria-label="Next achievement photograph"
              className="achievement-moments-viewer-nav is-next"
              onClick={() => moveBy(1)}
              type="button"
            >
              <ChevronRight size={24} />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
