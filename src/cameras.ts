/**
 * Cameras to collect. Edit this list to add or remove cameras; nothing else
 * needs to change. `slug` becomes the top-level folder in the bucket, so keep
 * it stable once a camera has been collecting.
 *
 * Source: public copy of WSDOT's camera list (see README). mercer-ramps
 * (005vc16679, camera 9537) and roanoke (005vc16802, camera 1031) were removed
 * on 2026-12-14 because their URLs return 404.
 */
export interface Camera {
  slug: string;
  title: string;
  cameraId: number;
  milepost: number;
  url: string;
}

export const CAMERAS: Camera[] = [
  { slug: "stewart-eastlake", title: "Stewart/Eastlake Ramp", cameraId: 9536, milepost: 166.4, url: "https://images.wsdot.wa.gov/nw/005vc16646.jpg" },
  { slug: "denny", title: "I-5: Denny Way", cameraId: 9365, milepost: 166.4, url: "https://images.wsdot.wa.gov/nw/005vc16645.jpg" },
  { slug: "john-st-express", title: "John St Express Lanes", cameraId: 9366, milepost: 166.4, url: "https://images.wsdot.wa.gov/nw/005vc16644.jpg" },
  { slug: "mercer-express", title: "Mercer St Express Lanes", cameraId: 9367, milepost: 166.7, url: "https://images.wsdot.wa.gov/nw/005vc16675.jpg" },
  { slug: "mercer-nb-ramp", title: "Mercer St NB Ramp", cameraId: 9538, milepost: 166.8, url: "https://images.wsdot.wa.gov/nw/005vc16687.jpg" },
  { slug: "mercer", title: "Mercer St", cameraId: 1030, milepost: 167.0, url: "https://images.wsdot.wa.gov/nw/005vc16702.jpg" },
  { slug: "lakeview-express", title: "Lakeview Express Lanes", cameraId: 9539, milepost: 167.0, url: "https://images.wsdot.wa.gov/nw/005vc16703.jpg" },
  { slug: "boylston", title: "Boylston Ave", cameraId: 9540, milepost: 167.6, url: "https://images.wsdot.wa.gov/nw/005vc16763.jpg" },
  { slug: "roanoke-express", title: "Roanoke St Express Lanes", cameraId: 9541, milepost: 168.0, url: "https://images.wsdot.wa.gov/nw/005vc16803.jpg" },
];
