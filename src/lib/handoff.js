// Hands a photo from the Detect page to the Report page within one session.
let pending = null;
export const setPendingPhoto = (file) => {
  pending = file;
};
export const takePendingPhoto = () => {
  const f = pending;
  pending = null;
  return f;
};
