let userPosition;

// Asks the browser once; every caller shares the answer.
function locateUser() {
  userPosition ??= new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      () => resolve(null),
    );
  });
  return userPosition;
}

// The distance in km, or null when the user's position is unknown.
async function getDistanceToLocation(lat, lon) {
  const user = await locateUser();
  return user
    ? getDistanceFromLatLonInKm(user.latitude, user.longitude, lat, lon)
    : null;
}

// Distance formula using Haversine
function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function deg2rad(deg) {
  return deg * (Math.PI / 180);
}

export default getDistanceToLocation;
