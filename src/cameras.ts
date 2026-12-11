/**
 * Cameras to collect. Edit this list to add or remove cameras; nothing else
 * needs to change. `slug` becomes the top-level folder in the bucket, so keep
 * it stable once a camera has been collecting.
 *
 * Source: public copy of WSDOT's camera list (see README). Status notes are
 * from a check on 2026-12-11.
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
  // Returned 404 on 2026-12-11. Kept so its http_error count shows in the logs; remove or fix the URL.
  { slug: "mercer-ramps", title: "Mercer St Ramps", cameraId: 9537, milepost: 166.8, url: "https://images.wsdot.wa.gov/nw/005vc16679.jpg" },
  { slug: "mercer-nb-ramp", title: "Mercer St NB Ramp", cameraId: 9538, milepost: 166.8, url: "https://images.wsdot.wa.gov/nw/005vc16687.jpg" },
  { slug: "mercer", title: "Mercer St", cameraId: 1030, milepost: 167.0, url: "https://images.wsdot.wa.gov/nw/005vc16702.jpg" },
  { slug: "lakeview-express", title: "Lakeview Express Lanes", cameraId: 9539, milepost: 167.0, url: "https://images.wsdot.wa.gov/nw/005vc16703.jpg" },
  { slug: "boylston", title: "Boylston Ave", cameraId: 9540, milepost: 167.6, url: "https://images.wsdot.wa.gov/nw/005vc16763.jpg" },
  // Returned 404 on 2026-12-11. Kept so its http_error count shows in the logs; remove or fix the URL.
  { slug: "roanoke", title: "Roanoke St", cameraId: 1031, milepost: 168.0, url: "https://images.wsdot.wa.gov/nw/005vc16802.jpg" },
  { slug: "roanoke-express", title: "Roanoke St Express Lanes", cameraId: 9541, milepost: 168.0, url: "https://images.wsdot.wa.gov/nw/005vc16803.jpg" },
];
