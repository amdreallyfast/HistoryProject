import { Vector3 } from "three"

export function ConvertLatLongToVec3(lat, long, sphereRadius) {
  const [x, y, z] = ConvertLatLongToXYZ(lat, long, sphereRadius)
  return new Vector3(x, y, z)
}

export function ConvertLatLongToXYZ(lat, long, sphereRadius) {
  // console.log({ lat: lat, long: long, radius: sphereRadius })

  // Move the POI box to the location on the globe indicated by lat/long.
  let latRadians = (lat / 180.0) * Math.PI
  let longRadians = (long / 180.0) * Math.PI

  let projectionOfRadiusOntoXZPlane = sphereRadius * Math.cos(latRadians)
  let x = Math.sin(longRadians) * projectionOfRadiusOntoXZPlane
  let y = Math.sin(latRadians) * sphereRadius
  let z = Math.cos(longRadians) * projectionOfRadiusOntoXZPlane
  // console.log({ x: x, y: y, z: z })
  // let z = 6
  if (isNaN(x) || isNaN(y) || isNaN(z)) {
    throw new Error(`Evaluated NaN: x: '${x}', y: '${y}', z: '${z}'
    Arguments: lat: '${lat}', long: '${long}', radius: '${sphereRadius}'`)
  }

  return [x, y, z]
}


// TODO: generalize and take "globeInfo", and modify "globeInfo" with a vector representing the origin vector for that planet
//  ??how to transform coordinate system to handle that??



export function ConvertXYZToLatLong(x, y, z, sphereRadius) {
  // Note: Camera defaults to being on the Z axis. With that perspective:
  //  -X is left, +X is right
  //  -Y is down, +Y is up
  //  -Z is towards the camera, +Z is away from camera
  // That makes XZ the horizontal plane.
  const radToDeg = 180.0 / Math.PI

  // Note: The arcsine trigonometry functions is only capable of calculating an angle 
  //  on the range [0, Pi]. The latitude is the vertical angle between the
  //  "earth center -> north pole" vector and the vertical component of a point on the globe. By 
  //  definition, the north pole is 0 degrees, and the south pole is 180 degrees, and so the 
  //  latitude is _always_ defined on the range [0, 180] degrees, and therefore the arcsine 
  //  function is always defined.
  let lenHypotenuse = sphereRadius
  // Rounding can push the ratio just past 1 at a pole, where asin gives NaN.
  let latRadians = Math.asin(Math.min(1, Math.max(-1, y / lenHypotenuse)))
  let latDegrees = latRadians * radToDeg

  // Note: In contrast, the longitude is defined as the horizontal angle between the 
  //  "earth center -> Greenwich Meridian" vector and the horizontal component of a point on the
  //  globe, and therefore it spans 360 degrees. Longitude is split into "west of the meridian" 
  //  (that is, negative) and "east of the meridian" (that is, positive), which creates 2x 180 
  //  degree halves of the earth. This globe is centered on the origin and is rotated so that the
  //  "Greenwich Meridian" vector is pointing straight down the -Z axis towards the camera. 
  //  Therefore, the longitude is the angle from Z towards X, on the range [-180,180] degrees.
  //  Note: Not acos(z / horizontal radius). On the 0 and 180 meridians rounding can push that
  //  ratio just past 1, which gives NaN.
  let longRadians = Math.atan2(x, z)
  let longDegrees = longRadians * radToDeg

  if (isNaN(latRadians) || isNaN(longRadians)) {
    throw new Error(`Evaluated NaN: latRadians: '${latRadians}', longRadians: '${longRadians}'
    Arguments: x: '${x}', y: '${y}', z: '${z}', radius: '${sphereRadius}'`)
  }

  // console.log({ x: x, y: y, z: z, lat: latRadians * radToDeg, long: longRadians * radToDeg })

  return [latDegrees, longDegrees]
}