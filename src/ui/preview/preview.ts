/**
 * Throwaway design preview. Open with `npm run preview:design`.
 * Not part of the app; removed once real screens consume the design system.
 */
import '../styles/tokens.css';
import '../styles/motion.css';
import '../styles/base.css';
import '../styles/components.css';
import './preview.css';

const root = document.documentElement;
const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing from preview page`);
  return el as T;
};

const motionToggle = byId<HTMLButtonElement>('toggle-motion');
motionToggle.addEventListener('click', () => {
  const on = root.dataset.motion !== 'reduce';
  if (on) root.dataset.motion = 'reduce';
  else delete root.dataset.motion;
  motionToggle.setAttribute('aria-pressed', String(on));
  motionToggle.textContent = `Force reduced motion: ${on ? 'on' : 'off'}`;
});

const samples = ['I need water', 'Yes', 'Thank you', 'Can you call my sister', 'I am cold'];
let count = 0;
const messages = byId<HTMLOListElement>('messages');
byId('add-message').addEventListener('click', () => {
  const li = document.createElement('li');
  li.className = 'pv-message m-fade-rise';
  li.textContent = samples[count++ % samples.length] ?? '';
  messages.append(li);
  // Two frames so the hidden state is committed before transitioning to shown.
  requestAnimationFrame(() => requestAnimationFrame(() => li.toggleAttribute('data-shown', true)));
});

const panel = byId('demo-panel');
const panelToggle = byId<HTMLButtonElement>('toggle-panel');
panelToggle.addEventListener('click', () => {
  const open = !panel.hasAttribute('data-shown');
  panel.toggleAttribute('data-shown', open);
  panelToggle.setAttribute('aria-expanded', String(open));
  panelToggle.textContent = open ? 'Close panel' : 'Open panel';
});
