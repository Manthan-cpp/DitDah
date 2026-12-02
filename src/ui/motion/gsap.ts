import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/**
 * The app's one GSAP instance, with ScrollTrigger registered. Import gsap from here so the plugin
 * is always registered before use. GSAP is used for motion only; nothing in decoding, speech, or
 * vibration depends on it.
 */
gsap.registerPlugin(ScrollTrigger);

export { gsap, ScrollTrigger };
