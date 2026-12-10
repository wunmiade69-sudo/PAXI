/**
 * Animation Utilities
 * Lightweight animations for Telegram Mini App
 * Enhanced with proper wheel rotation that lands on specific segments.
 */

export const animateValue = (
  _element: HTMLElement,
  start: number,
  end: number,
  duration: number = 1000,
  callback?: (value: number) => void
) => {
  const startTime = performance.now();

  const animate = (currentTime: number) => {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);

    const value = start + (end - start) * progress;
    callback?.(value);

    if (progress < 1) {
      requestAnimationFrame(animate);
    }
  };

  requestAnimationFrame(animate);
};

export const easeInOutQuad = (t: number): number => {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
};

export const easeOutCubic = (t: number): number => {
  return 1 - Math.pow(1 - t, 3);
};

export const easeInOutCubic = (t: number): number => {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

export const easeOutQuart = (t: number): number => {
  return 1 - Math.pow(1 - t, 4);
};

export const easeOutElastic = (t: number): number => {
  const c5 = (2 * Math.PI) / 4.5;
  return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c5) + 1;
};

export const easeOutBounce = (t: number): number => {
  const n1 = 7.5625;
  const d1 = 2.75;

  if (t < 1 / d1) {
    return n1 * t * t;
  } else if (t < 2 / d1) {
    return n1 * (t -= 1.5 / d1) * t + 0.75;
  } else if (t < 2.5 / d1) {
    return n1 * (t -= 2.25 / d1) * t + 0.9375;
  } else {
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  }
};

/**
 * Create a spin wheel animation that lands precisely on a target segment.
 *
 * @param element - The wheel SVG or HTML element to rotate
 * @param segmentIndex - The index of the segment to land on
 * @param totalSegments - Total number of segments on the wheel
 * @param duration - Animation duration in ms (default 4500)
 * @param minRotations - Minimum full rotations before landing (default 5)
 * @param currentRotation - Current rotation state to build upon
 * @param onComplete - Callback when animation completes
 * @returns The final rotation value
 */
export const createWheelSpinAnimation = (
  element: HTMLElement | SVGSVGElement,
  segmentIndex: number,
  totalSegments: number,
  duration: number = 4500,
  minRotations: number = 5,
  currentRotation: number = 0,
  onComplete?: (finalRotation: number) => void
): number => {
  const segmentAngle = 360 / totalSegments;
  // Pointer is at top (270 degrees in standard math angle)
  // We want the target segment's center to align with the pointer
  const targetAngle = 270 - (segmentIndex * segmentAngle + segmentAngle / 2);
  // Normalize target to 0-360
  const normalizedTarget = ((targetAngle % 360) + 360) % 360;
  const currentMod = currentRotation % 360;
  const additionalAngle = (normalizedTarget - currentMod + 360) % 360;
  const totalRotation = currentRotation + (minRotations * 360) + additionalAngle;

  const startTime = performance.now();
  const startRotation = currentRotation;

  const animate = (currentTime: number) => {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const easedProgress = easeOutQuart(progress);

    const currentAngle = startRotation + (totalRotation - startRotation) * easedProgress;
    element.style.transform = `rotate(${currentAngle}deg)`;

    if (progress < 1) {
      requestAnimationFrame(animate);
    } else {
      element.style.transform = `rotate(${totalRotation}deg)`;
      onComplete?.(totalRotation);
    }
  };

  requestAnimationFrame(animate);
  return totalRotation;
};

/**
 * Original rotation animation (continuous spinning, no target)
 */
export const createRotationAnimation = (
  element: HTMLElement | SVGSVGElement,
  duration: number = 1000,
  rotations: number = 1
) => {
  const startTime = performance.now();

  const animate = (currentTime: number) => {
    const elapsed = currentTime - startTime;
    const progress = (elapsed % duration) / duration;
    const rotation = progress * 360 * rotations;

    element.style.transform = `rotate(${rotation}deg)`;

    if (elapsed < duration) {
      requestAnimationFrame(animate);
    }
  };

  requestAnimationFrame(animate);
};

export const createPulseAnimation = (
  element: HTMLElement,
  minScale: number = 0.95,
  maxScale: number = 1.05,
  duration: number = 1000
) => {
  const startTime = performance.now();

  const animate = (currentTime: number) => {
    const elapsed = currentTime - startTime;
    const progress = (elapsed % duration) / duration;
    const scale = minScale + (maxScale - minScale) * Math.sin(progress * Math.PI);

    element.style.transform = `scale(${scale})`;
    requestAnimationFrame(animate);
  };

  requestAnimationFrame(animate);
};

export const createShakeAnimation = (
  element: HTMLElement,
  intensity: number = 5,
  duration: number = 500
) => {
  const startTime = performance.now();

  const animate = (currentTime: number) => {
    const elapsed = currentTime - startTime;
    const progress = elapsed / duration;

    if (progress < 1) {
      const x = (Math.random() - 0.5) * intensity * (1 - progress);
      element.style.transform = `translateX(${x}px)`;
      requestAnimationFrame(animate);
    } else {
      element.style.transform = 'translateX(0)';
    }
  };

  requestAnimationFrame(animate);
};

export const createSlideInAnimation = (
  element: HTMLElement,
  direction: 'left' | 'right' | 'top' | 'bottom' = 'bottom',
  duration: number = 300
) => {
  const startTime = performance.now();
  const directions = {
    left: { start: -100, end: 0, property: 'translateX' },
    right: { start: 100, end: 0, property: 'translateX' },
    top: { start: -100, end: 0, property: 'translateY' },
    bottom: { start: 100, end: 0, property: 'translateY' },
  };

  const directionConfig = directions[direction];

  const animate = (currentTime: number) => {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const value = directionConfig.start + (directionConfig.end - directionConfig.start) * easeOutCubic(progress);

    element.style.transform = `${directionConfig.property}(${value}%)`;

    if (progress < 1) {
      requestAnimationFrame(animate);
    }
  };

  requestAnimationFrame(animate);
};

export const createSpringAnimation = (
  element: HTMLElement,
  property: string,
  targetValue: number,
  stiffness: number = 0.1,
  damping: number = 0.8
) => {
  let velocity = 0;
  let currentValue = parseFloat(getComputedStyle(element).getPropertyValue(property));

  const animate = () => {
    const force = (targetValue - currentValue) * stiffness;
    velocity = (velocity + force) * damping;
    currentValue += velocity;

    element.style.setProperty(property, `${currentValue}px`);

    if (Math.abs(velocity) > 0.01 || Math.abs(targetValue - currentValue) > 0.01) {
      requestAnimationFrame(animate);
    }
  };

  requestAnimationFrame(animate);
};

/**
 * Create a box opening animation with explosion effect
 */
export const createBoxOpenAnimation = (
  element: HTMLElement,
  duration: number = 2500
): Promise<void> => {
  return new Promise((resolve) => {
    const startTime = performance.now();

    // Phase 1: Shake (0-500ms)
    // Phase 2: Scale up (500-1500ms)
    // Phase 3: Pop open (1500-2000ms)
    // Phase 4: Settle (2000-2500ms)

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      if (progress < 0.2) {
        // Shake phase
        const shakeIntensity = (1 - progress / 0.2) * 5;
        const x = (Math.random() - 0.5) * shakeIntensity;
        element.style.transform = `translateX(${x}px) scale(1)`;
      } else if (progress < 0.6) {
        // Scale up phase
        const scaleProgress = (progress - 0.2) / 0.4;
        const scale = 1 + 0.3 * easeOutCubic(scaleProgress);
        element.style.transform = `scale(${scale})`;
      } else if (progress < 0.8) {
        // Pop open
        const popProgress = (progress - 0.6) / 0.2;
        const scale = 1.3 - 0.3 * easeOutQuart(popProgress);
        element.style.transform = `scale(${scale})`;
      } else {
        // Settle
        element.style.transform = 'scale(1)';
      }

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        element.style.transform = 'scale(1)';
        resolve();
      }
    };

    requestAnimationFrame(animate);
  });
};

/**
 * Create a number counting animation
 */
export const animateCounter = (
  startValue: number,
  endValue: number,
  duration: number = 1000,
  onUpdate: (value: number) => void,
  onComplete?: () => void
): void => {
  const startTime = performance.now();

  const animate = (currentTime: number) => {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const easedProgress = easeOutQuart(progress);

    const currentValue = startValue + (endValue - startValue) * easedProgress;
    onUpdate(Math.round(currentValue));

    if (progress < 1) {
      requestAnimationFrame(animate);
    } else {
      onUpdate(endValue);
      onComplete?.();
    }
  };

  requestAnimationFrame(animate);
};
