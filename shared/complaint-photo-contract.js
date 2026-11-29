// Reserved identifiers for evidence attached to retired requests.
export const COMPLAINT_PHOTO_IDS = Object.freeze(["complaint_photo_1", "complaint_photo_2", "complaint_photo_3"]);

export function isComplaintPhotoId(id) {
  return COMPLAINT_PHOTO_IDS.includes(id);
}
