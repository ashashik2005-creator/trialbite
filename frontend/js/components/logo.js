/**
 * Missing-Photo Placeholder Guard for dishes awaiting replacement photography.
 */

export const MISSING_DISH_IMAGE_PATHS = new Set([
  "/assets/images/dish-garlic-naan.webp",
  "/assets/images/dish-dal-makhani.webp",
  "/assets/images/dish-momos.webp",
  "/assets/images/dish-manchurian.webp",
  "/assets/images/dish-garlic-bread.webp",
  "/assets/images/dish-kerala-curry.webp",
]);

export function renderMissingPhotoPlaceholder(label = "Fresh dish photo coming soon") {
  return `
    <div class="tb-missing-photo" role="img" aria-label="${label}">
      <svg width="54" height="42" viewBox="0 0 64 50" fill="none" aria-hidden="true">
        <ellipse cx="32" cy="34" rx="24" ry="9" fill="var(--bg-surface)" stroke="var(--border-strong)" stroke-width="1.75"/>
        <path d="M16 32 C 16 20, 48 20, 48 32" stroke="var(--link-text)" stroke-width="1.75" fill="var(--bg-raised)"/>
        <circle cx="32" cy="18" r="3" fill="var(--color-accent)"/>
        <path d="M24 12c0-2 1.2-3 1.2-5M32 10c0-2 1.2-3 1.2-5M40 12c0-2 1.2-3 1.2-5" stroke="var(--text-muted)" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
      <span>Photo pending</span>
    </div>`;
}
