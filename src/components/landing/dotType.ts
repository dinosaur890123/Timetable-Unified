// Turns words on the page into places for dots to land. The words are drawn to a scratch canvas exactly where the browser
// has set them, letter by letter, and points are picked from the ink.

const drawWords = (el: Element, box: DOMRect) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(box.width);
  canvas.height = Math.ceil(box.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const style = getComputedStyle(node.parentElement!);
    const size = parseFloat(style.fontSize);
    ctx.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ctx.measureText("x");
    [...node.data].forEach((letter, i) => {
      if (!letter.trim()) return;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const at = range.getBoundingClientRect();
      // The page may be zoomed (--ui-scale), so take the drawn size from the letter itself.
      const zoom = at.height / (up + down);
      ctx.font = `${style.fontWeight} ${size * zoom}px ${style.fontFamily}`;
      ctx.fillText(letter, at.left - box.left, at.top - box.top + up * zoom);
    });
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
};

/**
 * Dots for each element, as [x, y, order, size, four randoms]. Positions are on screen, `order` runs 0 to 1 across the
 * element so it can be written from left to right.
 */
export const dotsForWords = (elements: Element[], view: { x: number; y: number }, limit: number) => {
  const words = elements.map(el => {
    const box = el.getBoundingClientRect();
    const { data, width, height } = drawWords(el, box);
    const ink: number[] = [];
    for (let i = 3, n = 0; i < data.length; i += 4, n++) if (data[i] > 110) ink.push(n);
    const fine = parseFloat(getComputedStyle(el).fontSize) < 30;
    return { box, ink, width, height, fine, wanted: ink.length / (fine ? 1.1 : 2.2) };
  });
  const total = words.reduce((sum, word) => sum + word.wanted, 0);
  const scale = Math.min(1, limit / Math.max(1, total));
  const dots: number[] = [];
  words.forEach(({ box, ink, width, fine, wanted }) => {
    for (let n = Math.floor(wanted * scale); n > 0 && ink.length; n--) {
      const pixel = ink[Math.floor(Math.random() * ink.length)];
      const x = pixel % width + Math.random();
      const y = Math.floor(pixel / width) + Math.random();
      dots.push(box.left - view.x + x, box.top - view.y + y, x / width, fine ? 0.75 : 1.35, Math.random(), Math.random(), Math.random(), Math.random());
    }
  });
  return new Float32Array(dots);
};
