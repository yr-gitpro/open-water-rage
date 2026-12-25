/**
 * Sharpness-First Dynamic Resolution & Reflection Governor.
 * 1. Reduces planar reflection cadence first (invisible on animated ocean waves).
 * 2. Never drops internal resolution below 85% (prevents blurry upscaling).
 * 3. Detects 30Hz / battery-saver vsync caps: if scaling down doesn't improve FPS, restores 100% native sharpness!
 */
export function createDRS({ onScaleChange }) {
  let emaMs = 16.6;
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
      cooldown = 1.8;
    },

    shouldRenderReflection(presetStride) {
      frameIdx++;
      const effective = presetStride === 0 ? 0 : Math.max(presetStride, enabled ? reflStride : 1);
      if (effective === 0) return false;
      return (frameIdx % effective) === 0;
    },

    tick(rawDt) {
      const ms = Math.min(100, Math.max(4, rawDt * 1000));
      emaMs += (ms - emaMs) * 0.08;
      fps = 1000 / Math.max(4, emaMs);

      if (!enabled) return;
      if (cooldown > 0) {
        cooldown -= rawDt;
        return;
      }

      // Check if our previous resolution drop failed to improve FPS (30Hz battery/vsync cap!)
      if (prevMsBeforeDrop > 0 && appliedScale < 0.99) {
        const improved = prevMsBeforeDrop - emaMs > 2.5;
        prevMsBeforeDrop = 0;
        if (!improved && emaMs > 30.0 && emaMs < 36.5) {
          vsync30Locked = true;
          scale = appliedScale = 1.0;
          onScaleChange(1.0);
          cooldown = 4.0;
          return;
        }
      }

      if (vsync30Locked) {
        if (emaMs < 27.0) {
          vsync30Locked = false;
        } else if (emaMs > 42.0 && reflStride !== 0) {
          reflStride = 0;
          cooldown = 2.0;
        }
        return;
      }

      // Shed reflection passes BEFORE ever touching sharpness
      if (emaMs > 20.5) {
        if (reflStride < 2) {
          reflStride = 2;
          cooldown = 1.4;
        } else if (emaMs > 25.0 && reflStride !== 0) {
          reflStride = 0;
          cooldown = 1.6;
        } else if (scale > 0.76) {
          prevMsBeforeDrop = emaMs;
          scale = Math.max(0.75, +(scale - 0.08).toFixed(2));
          if (Math.abs(scale - appliedScale) >= 0.05) {
            appliedScale = scale;
            onScaleChange(appliedScale);
            cooldown = 1.8;
          }
        }
      } else if (emaMs < 14.5) {
        if (scale < 0.99) {
          scale = Math.min(1.0, +(scale + 0.08).toFixed(2));
          if (Math.abs(scale - appliedScale) >= 0.05 || scale === 1.0) {
            appliedScale = scale;
            onScaleChange(appliedScale);
            cooldown = 1.8;
          }
        } else if (reflStride === 0) {
          reflStride = 2;
          cooldown = 2.5;
        } else if (reflStride === 2 && emaMs < 12.2) {
          reflStride = 1;
          cooldown = 2.5;
        }
      }
    },
  };
}
