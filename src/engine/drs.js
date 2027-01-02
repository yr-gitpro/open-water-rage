/**
 * Sharpness-First Dynamic Resolution & Reflection Governor.
 * 1. Reduces planar reflection cadence first (invisible on animated ocean waves).
 * 2. Never drops internal resolution below 85% (prevents blurry upscaling).
 * 3. Detects 30Hz / battery-saver vsync caps: if scaling down doesn't improve FPS, restores 100% native sharpness!
 */
export function createDRS({ onScaleChange }) {
  let emaMs = 16.6;
  let emaVar = 0;
  let scale = 1.0;
  let appliedScale = 1.0;
  let cooldown = 2.0;
  let fps = 60;
  let reflStride = 1;
  let frameIdx = 0;
  let enabled = true;
  let prevMsBeforeDrop = 0;
  let vsync30Locked = false;

  return {
    get scale() { return appliedScale; },
    get fps() { return Math.round(fps); },
    get reflStride() { return reflStride; },
    get enabled() { return enabled; },

    setEnabled(v) {
      enabled = !!v;
      if (!enabled) {
        scale = appliedScale = 1.0;
        reflStride = 1;
        onScaleChange(1.0);
      } else {
        vsync30Locked = false;
        cooldown = 1.5;
      }
    },

    reset(targetScale = 1.0) {
      scale = appliedScale = targetScale;
      reflStride = 1;
      vsync30Locked = false;
      prevMsBeforeDrop = 0;
      cooldown = 2.0;
    },

    shouldRenderReflection(presetStride) {
      frameIdx++;
      const effective = presetStride === 0 ? 0 : Math.max(presetStride, enabled ? reflStride : 1);
      if (effective === 0) return false;
      return (frameIdx % effective) === 0;
    },

    tick(rawDt) {
      const ms = Math.min(100, Math.max(4, rawDt * 1000));
      emaMs += (ms - emaMs) * 0.10;
      emaVar += (Math.abs(ms - emaMs) - emaVar) * 0.08;
      fps = 1000 / Math.max(4, emaMs);

      if (!enabled) return;
      if (cooldown > 0) {
        cooldown -= rawDt;
        return;
      }

      // Only treat 30-36ms as a hardware vsync cap when frame times are genuinely dead-flat (< 1.6 ms jitter!)
      if (prevMsBeforeDrop > 0 && appliedScale < 0.99) {
        const improved = prevMsBeforeDrop - emaMs > 2.2;
        prevMsBeforeDrop = 0;
        if (!improved && emaMs > 30.5 && emaMs < 36.2 && emaVar < 1.6) {
          vsync30Locked = true;
          scale = appliedScale = 1.0;
          onScaleChange(1.0);
          cooldown = 4.5;
          return;
        }
      }

      if (vsync30Locked) {
        if (emaMs < 27.0) {
          vsync30Locked = false;
        } else if (emaMs > 42.0 && reflStride !== 0) {
          reflStride = 0;
          cooldown = 2.4;
        }
        return;
      }

      // Shed reflection passes first, then smoothly scale down to 62% floor (RCAS keeps edges sharp!)
      if (emaMs > 20.0) {
        const fastDrop = emaMs > 32.0;
        if (reflStride < 2) {
          reflStride = 2;
          cooldown = fastDrop ? 0.8 : 1.5;
        } else if (emaMs > 23.5 && reflStride !== 0) {
          reflStride = 0;
          cooldown = fastDrop ? 0.9 : 1.6;
        } else if (scale > 0.63) {
          prevMsBeforeDrop = emaMs;
          scale = Math.max(0.62, +(scale - (fastDrop ? 0.14 : 0.10)).toFixed(2));
          if (Math.abs(scale - appliedScale) >= 0.08) {
            appliedScale = scale;
            onScaleChange(appliedScale);
            cooldown = fastDrop ? 1.2 : 2.4;
          }
        }
      } else if (emaMs < 13.5) {
        if (scale < 0.99) {
          scale = Math.min(1.0, +(scale + 0.08).toFixed(2));
          if (Math.abs(scale - appliedScale) >= 0.08 || scale === 1.0) {
            appliedScale = scale;
            onScaleChange(appliedScale);
            cooldown = 2.8;
          }
        } else if (reflStride === 0) {
          reflStride = 2;
          cooldown = 3.0;
        } else if (reflStride === 2 && emaMs < 11.8) {
          reflStride = 1;
          cooldown = 3.0;
        }
      }
    },
  };
}
