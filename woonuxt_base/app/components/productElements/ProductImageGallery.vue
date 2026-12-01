<script setup lang="ts">
import type { ImageFragment, Product, Variation } from '#types/gql';

const { FALLBACK_IMG } = useHelpers();
const props = defineProps<{
  mainImage: ImageFragment;
  gallery: { nodes: ImageFragment[] };
  node: Product | Variation;
  activeVariation?: Variation | null;
}>();
const source = (img?: ImageFragment | null) => img?.sourceUrl || FALLBACK_IMG;
const images = computed(() => {
  const seen = new Set<string>();
  return [props.mainImage, ...(props.gallery?.nodes || []), props.activeVariation?.image]
    .filter((img): img is ImageFragment => !!img)
    .filter(img => { const key = source(img); if (seen.has(key)) return false; seen.add(key); return true; });
});
const index = ref(0);
const current = computed(() => images.value[index.value] || props.mainImage);
const track = ref<HTMLElement | null>(null);
const viewer = ref(false);
const closeButton = ref<HTMLButtonElement | null>(null);
const zoom = ref(1);
const x = ref(0), y = ref(0);
const stage = ref<HTMLElement | null>(null);

let previousFocus: HTMLElement | null = null;
let oldOverflow = '';
let lastTap = 0;
let tapStart: Point | undefined;
function tapDown(e: PointerEvent) {
  tapStart = { x: e.clientX, y: e.clientY };
}
let tapX = 0, tapY = 0;
let scrollFrame = 0;
const resetZoom = () => { zoom.value = 1; x.value = 0; y.value = 0; };
function clampPan() {
  const w = stage.value?.clientWidth || 0, h = stage.value?.clientHeight || 0;
  x.value = Math.max(-w * (zoom.value - 1) / 2, Math.min(w * (zoom.value - 1) / 2, x.value));
  y.value = Math.max(-h * (zoom.value - 1) / 2, Math.min(h * (zoom.value - 1) / 2, y.value));
}
function setZoom(value: number) { zoom.value = Math.max(1, Math.min(4, value)); clampPan(); }
function go(i: number, smooth = true) {
  const n = images.value.length;
  if (!n) return;
  index.value = (i + n) % n;
  resetZoom();
  const el = track.value;
  if (el) {
    const slide = el.children[index.value] as HTMLElement | undefined;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const left = index.value === n - 1 ? maxScroll : Math.min(slide?.offsetLeft ?? 0, maxScroll);
    el.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
  }
}
function onScroll() {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    const el = track.value;
    if (el?.clientWidth && !viewer.value) {
      const slides = Array.from(el.children) as HTMLElement[];
      let nearest = 0;
      let best = Infinity;
      slides.forEach((slide, i) => {
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const target = i === slides.length - 1 ? maxScroll : Math.min(slide.offsetLeft, maxScroll);
        const d = Math.abs(target - el.scrollLeft);
        if (d < best) { best = d; nearest = i; }
      });
      index.value = nearest;
    }
  });
}
watch(() => props.mainImage.sourceUrl, () => nextTick(() => go(0, false)));
watch(() => props.activeVariation?.image?.sourceUrl, url => {
  const i = images.value.findIndex(img => img.sourceUrl === url);
  if (i >= 0) nextTick(() => go(i, false));
}, { immediate: true });
function openViewer(i = index.value) {
  if (viewer.value) return;
  previousFocus = document.activeElement as HTMLElement;
  oldOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  index.value = i; resetZoom(); viewer.value = true;
  nextTick(() => closeButton.value?.focus());
}
function closeViewer() {
  viewer.value = false; resetZoom(); pointers.clear();
  document.body.style.overflow = oldOverflow;
  nextTick(() => { go(index.value, false); previousFocus?.focus(); });
}
function tap(e: PointerEvent, i: number) {
  if (e.pointerType !== 'touch' || !tapStart) return;
  const moved = pointDistance(tapStart, { x: e.clientX, y: e.clientY });
  tapStart = undefined;
  if (moved > 12) { lastTap = 0; return; }
  const now = Date.now();
  if (now - lastTap < 320 && pointDistance({ x: e.clientX, y: e.clientY }, { x: tapX, y: tapY }) < 35) { lastTap = 0; openViewer(i); }
  else { lastTap = now; tapX = e.clientX; tapY = e.clientY; }
}
type Point = { x: number; y: number };
const pointers = new Map<number, Point>();
function pointDistance(a?: Point, b?: Point): number {
  if (!a || !b) return 0;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}
let startX = 0, startY = 0, lastX = 0, lastY = 0, distance = 0, pinched = false;
function pointerDown(e: PointerEvent) {
  stage.value?.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) { startX = lastX = e.clientX; startY = lastY = e.clientY; pinched = false; }
  if (pointers.size === 2) { const [a,b] = [...pointers.values()]; distance = pointDistance(a, b); pinched = true; }
}
function pointerMove(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a,b] = [...pointers.values()]; const d = pointDistance(a, b);
    if (distance > 0 && d > 0) setZoom(zoom.value * d / distance);
    distance = d;
  } else if (pointers.size === 1 && zoom.value > 1 && !pinched) {
    x.value += e.clientX-lastX; y.value += e.clientY-lastY; clampPan();
  }
  lastX = e.clientX; lastY = e.clientY;
}
function pointerUp(e: PointerEvent) {
  pointers.delete(e.pointerId);
  if (!pointers.size && !pinched && zoom.value === 1 && e.type !== 'pointercancel') {
    const dx = e.clientX-startX, dy = e.clientY-startY;
    if (Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)) go(index.value + (dx<0?1:-1), false);
  }
}
function keys(e: KeyboardEvent) {
  if (!viewer.value) return;
  if (e.key === 'Escape') closeViewer();
  else if (e.key === 'ArrowRight') go(index.value+1, false);
  else if (e.key === 'ArrowLeft') go(index.value-1, false);
  else if (e.key === '+' || e.key === '=') setZoom(zoom.value+.5);
  else if (e.key === '-') setZoom(zoom.value-.5);
  else if (e.key === 'Tab') {
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.much-viewer button:not([disabled])'));
    const first = buttons[0], last = buttons[buttons.length-1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  }
}
function resize() { go(index.value, false); clampPan(); }
onMounted(() => { window.addEventListener('keydown', keys); window.addEventListener('resize', resize); go(index.value, false); });
onBeforeUnmount(() => { window.removeEventListener('keydown', keys); window.removeEventListener('resize', resize); if (scrollFrame) cancelAnimationFrame(scrollFrame); if (viewer.value) document.body.style.overflow = oldOverflow; });
</script>

<template>
  <div class="much-gallery">
    <div class="gallery-main">
      <div ref="track" class="gallery-track" :class="{ single: images.length <= 1 }" tabindex="0" aria-label="Images du produit" @scroll.passive="onScroll" @keydown.left.prevent="go(index-1)" @keydown.right.prevent="go(index+1)">
        <div v-for="(img, i) in images.length ? images : [mainImage]" :key="source(img)" class="gallery-slide" @dblclick="openViewer(i)" @pointerdown="tapDown" @pointerup="tap($event, i)" @pointercancel="tapStart = undefined; lastTap = 0">
          <NuxtImg :src="source(img)" :alt="img.altText || node.name || 'Produit'" width="800" height="800" sizes="86vw md:45vw xl:640px" densities="1x 2x" format="webp" :quality="75" :loading="i === 0 ? 'eager' : 'lazy'" :fetchpriority="i === 0 ? 'high' : 'low'" :preload="i === 0" decoding="async" class="gallery-photo" draggable="false" />
          <button class="gallery-open" type="button" :aria-label="`Agrandir l’image ${i+1}`" @click.stop="openViewer(i)"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></svg></button>
        </div>
      </div>
    </div>
    <Teleport to="body">
      <div v-if="viewer" class="much-viewer" role="dialog" aria-modal="true" aria-label="Galerie plein écran">
        <header class="viewer-header"><span>{{ index+1 }} / {{ images.length || 1 }}</span><div class="viewer-controls"><button type="button" aria-label="Réduire le zoom" @click="setZoom(zoom-.5)">−</button><button type="button" aria-label="Réinitialiser le zoom" @click="resetZoom">{{ Math.round(zoom*100) }}%</button><button type="button" aria-label="Agrandir" @click="setZoom(zoom+.5)">+</button><button ref="closeButton" class="viewer-close" type="button" aria-label="Fermer la galerie et revenir au produit" @click="closeViewer"><span aria-hidden="true">✕</span> Fermer</button></div></header>
        <div ref="stage" class="viewer-stage" @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerUp" @pointercancel="pointerUp" @wheel.prevent="setZoom(zoom + ($event.deltaY < 0 ? .25 : -.25))" @dblclick="zoom > 1 ? resetZoom() : setZoom(2)">
          <NuxtImg :src="source(current)" :alt="current?.altText || node.name || 'Produit'" width="1600" format="webp" :quality="85" class="viewer-photo" :style="{ transform: `translate(${x}px,${y}px) scale(${zoom})` }" draggable="false" />
        </div>
        <footer class="viewer-footer"><button type="button" :disabled="images.length<2" aria-label="Image précédente" @click="go(index-1,false)">‹</button><span>Glissez pour naviguer · Pincez pour zoomer</span><button type="button" :disabled="images.length<2" aria-label="Image suivante" @click="go(index+1,false)">›</button></footer>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.much-gallery{width:100%;min-width:0;display:block}
.gallery-main{position:relative;min-width:0;background:#eaeaea;border-radius:3px}
.gallery-track{position:relative;display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;touch-action:pan-x pan-y;scrollbar-width:thin;scrollbar-color:#aaa #eaeaea;padding-top:6px;padding-bottom:5px;background:#eaeaea;border-radius:3px;-webkit-overflow-scrolling:touch}
.gallery-track::-webkit-scrollbar{height:5px}
.gallery-track::-webkit-scrollbar-thumb{background:#aaa;border-radius:3px}
.gallery-track::-webkit-scrollbar-track{background:#eaeaea}
.gallery-slide:last-child{scroll-snap-align:end}
.gallery-slide{position:relative;flex:0 0 86%;min-width:0;aspect-ratio:1;scroll-snap-align:start;scroll-snap-stop:always;border-radius:3px;overflow:hidden;background:#eaeaea;user-select:none;cursor:zoom-in}
.gallery-track.single .gallery-slide{flex-basis:100%}
.gallery-track.single .gallery-slide{scroll-snap-align:start}
.gallery-photo{display:block;width:100%;height:100%;object-fit:contain}
.gallery-open{position:absolute;right:8px;bottom:8px;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#ffffffd9;color:#333;opacity:0}
.gallery-slide:hover .gallery-open,.gallery-open:focus-visible{opacity:1}
@media(pointer:coarse){.gallery-open{opacity:1;width:30px;height:30px;background:#ffffffb3}}
.much-viewer{position:fixed;inset:0;z-index:99999;background:#111;color:white;display:flex;flex-direction:column;height:100%;height:100dvh;overscroll-behavior:contain}.viewer-header,.viewer-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px;flex-shrink:0}.viewer-header{padding-top:max(12px,env(safe-area-inset-top))}.viewer-footer{padding-bottom:max(12px,env(safe-area-inset-bottom));font-size:12px;text-align:center}.viewer-controls{display:flex;gap:6px}.much-viewer button{min-width:40px;min-height:40px;padding:6px;background:#333;border-radius:8px;color:white}.much-viewer button:disabled{opacity:.3}.viewer-stage{flex:1;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center;touch-action:none;user-select:none}.viewer-photo{width:100%;height:100%;object-fit:contain;pointer-events:none;transform-origin:center}.viewer-footer button{font-size:26px}

/* Bouton de fermeture clairement identifiable */
.much-viewer .viewer-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 8px 12px;
  background: #dc2626;
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  border-radius: 6px;
  flex-shrink: 0;
}
.much-viewer .viewer-close:hover { background: #b91c1c; }
.much-viewer .viewer-close:focus-visible { outline: 2px solid white; outline-offset: 2px; }
@media (max-width: 360px) {
  .viewer-header { padding-left: 8px; padding-right: 8px; gap: 4px; }
  .viewer-controls { gap: 4px; }
  .much-viewer .viewer-close { padding: 8px; }
}
@media (max-width: 767px) {
  .much-gallery {
    width: calc(100% + 12px);
    max-width: none;
    margin-left: -4px;
    margin-right: -4px;
  }
}
</style>
