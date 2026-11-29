import exifr from "exifr";

const EMPTY_GPS = {
  latitude: null,
  longitude: null,
  gpsAccuracy: null,
};

export async function extractGpsMetadata(imageBytes) {
  try {
    const metadata = await exifr.parse(imageBytes, { gps: true });
    const latitude = metadata?.latitude;
    const longitude = metadata?.longitude;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return { ...EMPTY_GPS };
    }

    const accuracy = metadata.GPSDOP;
    return {
      latitude,
      longitude,
      gpsAccuracy:
        Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 999999.99
          ? accuracy
          : null,
    };
  } catch {
    return { ...EMPTY_GPS };
  }
}
