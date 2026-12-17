//! Editable cubic paths in shape-layer coordinates, shared by preview and export.
use crate::pen_path::PenPath;
use crate::shapes::ShapeStyle;
use crate::uv_selection::uv_pixel_bounds;

#[path = "stripe_profile.rs"]
pub(crate) mod stripe_profile;

const BINS: usize = 128;
type Point = [f64; 2];
struct Segment {
    start: Point,
    delta: Point,
    end_y: f64,
    inv_length2: f64,
    distance: f64,
    length: f64,
    left: f64,
    right: f64,
}

#[derive(Default, PartialEq, Clone, Copy)]
pub(crate) enum Cap { #[default] Round, Butt, Square }
#[derive(Default, PartialEq, Clone, Copy)]
pub(crate) enum Join { #[default] Round, Bevel, Miter }

#[derive(Default)]
pub(crate) struct PathEffects {
    pub motif: Option<stripe_profile::Motif>,
    pub cap: Cap,
    pub join: Join,
    pub bands: Vec<([f32; 3], f64)>,
    pub dash: Option<[f64; 3]>,
    pub outline: Option<([f32; 3], f64)>,
    pub end_width: Option<f64>,
    pub stroke_end: Option<[f32; 3]>,
    pub fill_end: Option<[f32; 3]>,
    pub fill_angle: f64,
    pub radial_fill: bool,
    pub mirror_x: bool,
    pub mirror_y: bool,
}

fn mix(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * t)
}

pub(crate) struct PathPaint {
    profile: Option<stripe_profile::Profile>,
    effects: PathEffects,
    closed: bool,
    max_radius: f64,
    arc_length: f64,
    fill_axis: [f64; 3],
    radial: [f64; 4],
    ink_bounds: [f64; 4],
    grid: [usize; 4],
    center: Point,
    angle: Point,
    scale: Point,
    segments: Vec<Segment>,
    rows: Vec<Vec<u32>>,
    height: f64,
    aa: f64,
    radius: f64,
    fill: Option<[f32; 3]>,
    stroke: [f32; 3],
}

fn painted_position(s: &Segment, total: f64, t: f64, [on, off, phase]: [f64; 3]) -> Option<f64> {
    let length = s.length * total;
    if length < 1e-12 { return None; }
    let at = t * length;
    let local = (s.distance * total + at + phase).rem_euclid(on + off);
    if local <= on { return Some(t); }
    let prev = at - (local - on);
    let next = at + (on + off - local);
    if prev >= 0. && (next > length || at - prev <= next - at) {
        Some(prev / length)
    } else if next <= length {
        Some(next / length)
    } else {
        None
    }
}

fn bin(y: f64, height: f64) -> usize {
    (((y / height + 0.5) * BINS as f64) as usize).min(BINS - 1)
}

impl PathPaint {
    pub(crate) fn prepare(
        grid: [usize; 4],
        [cx, cy, extent, angle, sx, sy]: [f64; 6],
        style: &ShapeStyle,
        geometry: &PenPath,
        effects: PathEffects,
    ) -> (Self, [usize; 4]) {
        let [width, height] = style.dimensions;
        let (sin, cos) = angle.to_radians().sin_cos();
        let unit = extent / width.max(height);
        let (sx, sy) = (unit * sx, unit * sy);
        let aa = 1. / (grid[1] as f64 * sx.abs().min(sy.abs()));
        let radius = style.stroke_width * 0.5;
        let max_radius = radius.max(effects.end_width.unwrap_or(0.) * 0.5)
            + effects.outline.map_or(0., |(_, width)| width)
            + effects.bands.iter().map(|b| b.1).sum::<f64>();
        // Miter limit of four half-widths. Square tips can reach sqrt(2) radii.
        let max_radius = max_radius * if effects.join == Join::Miter { 4. }
            else if effects.cap == Cap::Square { std::f64::consts::SQRT_2 } else { 1. };
        let pad = max_radius + aa;
        let mut distance = 0.;
        let (fy,fx) = effects.fill_angle.to_radians().sin_cos();
        let (mut first_ink, mut last_ink) = (f64::INFINITY, f64::NEG_INFINITY);
        let mut rows = vec![Vec::new(); BINS];
        let mut segments = Vec::new();
        let mut prev: Option<Point> = None;
        let mut lower = [f64::INFINITY; 2];
        let mut upper = [f64::NEG_INFINITY; 2];
        let anchors: Vec<_> = geometry.anchors.iter().map(|a| a.controls()).collect();
        crate::pen_geometry::flatten(&anchors, geometry.closed, |[u,v]| {
            let point = [(u - 0.5) * width, (v - 0.5) * height];
            for i in 0..2 {
                lower[i] = lower[i].min(point[i]);
                upper[i] = upper[i].max(point[i]);
            }
            let position = fx*point[0] + fy*point[1];
            first_ink = first_ink.min(position);
            last_ink = last_ink.max(position);
            if let Some(start) = prev {
                let dx = point[0] - start[0];
                let dy = point[1] - start[1];
                if dx.hypot(dy) < 1e-12 { return; }
                let first = bin(start[1].min(point[1]) - pad, height);
                let last = bin(start[1].max(point[1]) + pad, height);
                for bucket in &mut rows[first..=last] {
                    bucket.push(segments.len() as u32);
                }
                let length = dx.hypot(dy);
                segments.push(Segment {
                    distance, length,
                    start, delta: [dx,dy], end_y: point[1],
                    inv_length2: 1. / (dx*dx + dy*dy).max(1e-24),
                    left: start[0].min(point[0]) - pad,
                    right: start[0].max(point[0]) + pad,
                });
                distance += length;
            }
            prev = Some(point);
        });
        let mut effects = effects;
        // Fit integral repeats to a loop, so the closing node has no short final dash.
        if geometry.closed && distance > 0. {
            if let Some([on, off, phase]) = effects.dash {
                let period = on + off;
                let scale = distance / (distance / period).round().max(1.) / period;
                effects.dash = Some([on * scale, off * scale, phase * scale]);
            }
        }
        // The parameter follows the actual flattened arc, not anchor indices.
        for segment in &mut segments {
            segment.distance /= distance.max(1e-12);
            segment.length /= distance.max(1e-12);
        }
        let range = (last_ink - first_ink).max(1e-12);
        let a = sx.abs() * (lower[0].abs().max(upper[0].abs()) + pad);
        let b = sy.abs() * (lower[1].abs().max(upper[1].abs()) + pad);
        let w = cos.abs()*a + sin.abs()*b;
        let h = sin.abs()*a + cos.abs()*b;
        let bounds = uv_pixel_bounds(grid, [cx-w, cy-h, cx+w, cy+h]);
        (Self {
            grid, center:[cx,cy], angle:[cos,sin], scale:[sx,sy],
            segments, rows, height, aa, radius,
            profile: effects.motif.map(|m| m.fit(distance, geometry.closed)),
            effects, closed: geometry.closed, max_radius, arc_length: distance,
            radial: [(lower[0]+upper[0])*0.5,(lower[1]+upper[1])*0.5,
                2./(upper[0]-lower[0]).max(1e-12),2./(upper[1]-lower[1]).max(1e-12)],
            fill_axis: [fx/range, fy/range, -first_ink/range],
            ink_bounds: [lower[0]-pad,lower[1]-pad,upper[0]+pad,upper[1]+pad],
            fill: (style.filled && geometry.closed).then_some(style.fill),
            stroke: style.stroke,
        }, bounds)
    }

    // At a join only the wedge beyond both segment ends needs extra ink.
    // Return the effective radius needed to cover a point and its butt-cap mask.
    fn tip(&self, index: usize, t: f64, x: f64, y: f64) -> Option<(f64, f64)> {
        let s = &self.segments[index];
        let [dx,dy] = s.delta;
        let sign = if x*dx + y*dy > 0. { 1. } else { -1. };
        let k = sign * s.inv_length2.sqrt();
        let (u,v) = (dx*k,dy*k);
        let along = x*u+y*v;
        let across = (x*v-y*u).abs();
        let n = self.segments.len();
        let neighbor = if t == 0. && sign < 0. && (index > 0 || self.closed) {
            Some((index+n-1)%n)
        } else if t == 1. && sign > 0. && (index+1 < n || self.closed) {
            Some((index+1)%n)
        } else { None };
        let continuous = self.effects.dash.is_none_or(|[on,off,phase]| {
            let at = ((s.distance+t*s.length)*self.arc_length + phase).rem_euclid(on+off);
            at > 1e-8 && at < on-1e-8
        });
        if let Some(j) = neighbor.filter(|_| continuous) {
            if self.effects.join != Join::Round {
                let other = &self.segments[j];
                let k = -sign * other.inv_length2.sqrt();
                let (a,b) = (other.delta[0]*k,other.delta[1]*k);
                let beyond = x*a+y*b;
                if beyond < -1e-9 { return None; }
                let dot = (u*a+v*b).clamp(-1.,1.);
                let sin = (u*b-v*a).abs();
                if self.effects.join == Join::Miter && 1.-dot >= 0.125 {
                    return Some((across.max((x*b-y*a).abs()).powi(2),1.));
                }
                // Bevel is the chord joining the two offset endpoints.
                if sin > 1e-9 { return Some((((along+beyond)/sin).powi(2),1.)); }
                if dot > 0. { return None; }
            }
        } else {
            match self.effects.cap {
                Cap::Butt if along >= self.aa*0.5 => return None,
                Cap::Butt => return Some((across*across,0.5-along/self.aa)),
                Cap::Square => return Some((across.max(along).powi(2),1.)),
                Cap::Round => {}
            }
        }
        Some((x*x+y*y,1.))
    }

    // Even-odd interiors. Distance is measured before the
    // layer transform so a nonuniform stretch acts on the entire artwork.
    pub(crate) fn sample(&self, x: f64, y: f64) -> [f32; 4] {
        let mut pixel = self.single(x, y);
        // The copies form one shape. Identical pixels on the axis must not
        // become darker or more opaque when the original crosses its reflection.
        let mut merge = |q: [f32; 4]| {
            if q[3] > pixel[3] { pixel = q; }
        };
        if self.effects.mirror_x { merge(self.single(-x, y)); }
        if self.effects.mirror_y { merge(self.single(x, -y)); }
        if self.effects.mirror_x && self.effects.mirror_y { merge(self.single(-x, -y)); }
        pixel
    }

    fn single(&self, x: f64, y: f64) -> [f32; 4] {
        let [x0, y0, x1, y1] = self.ink_bounds;
        if x < x0 || y < y0 || x > x1 || y > y1 { return [0.; 4]; }
        let mut inside = false;
        let mut d2 = (self.max_radius + self.aa).powi(2);
        let mut progress = 0.;
        let mut fill_d2 = d2;
        let mut cap_mask = 1.;
        let custom = self.effects.cap != Cap::Round || self.effects.join != Join::Round;
        for &i in &self.rows[bin(y, self.height)] {
            let s = &self.segments[i as usize];
            if x > s.right { continue; }
            let [dx,dy] = s.delta;
            let (px,py) = (x - s.start[0], y - s.start[1]);
            if self.fill.is_some() && (s.start[1] > y) != (s.end_y > y) && px < py*dx/dy {
                inside = !inside;
            }
            if x < s.left { continue; }
            let projection = (px*dx + py*dy)*s.inv_length2;
            let t = projection.clamp(0., 1.);
            if custom && self.fill.is_some() {
                fill_d2 = fill_d2.min((px-t*dx).powi(2) + (py-t*dy).powi(2));
            }
            // Fill follows the unbroken contour. Stroke and casing use the
            // closest painted interval on this segment, including round caps.
            let t = if let Some(dash) = self.effects.dash {
                if self.fill.is_some() {
                    fill_d2 = fill_d2.min((px-t*dx).powi(2) + (py-t*dy).powi(2));
                }
                let Some(position) = painted_position(s, self.arc_length, t, dash) else { continue };
                position
            } else { t };
            let (rx,ry) = (px-t*dx,py-t*dy);
            let (sq,mask) = if custom && projection != t {
                let Some(hit) = self.tip(i as usize,t,rx,ry) else { continue };
                hit
            } else { (rx*rx+ry*ry,1.) };
            if sq < d2 || (sq == d2 && mask > cap_mask) {
                cap_mask = mask;
                d2 = sq;
                progress = s.distance + t * s.length;
            }
        }
        let distance = d2.sqrt();
        let edge = |d:f64| (0.5 + d/self.aa).clamp(0.,1.) as f32;
        // On a loop return to the starting style at the closing seam.
        let t = if self.closed { 1. - (2.*progress - 1.).abs() } else { progress };
        let radius = self.effects.end_width.map_or(self.radius, |w| self.radius + (w * 0.5 - self.radius) * t);
        let radius = radius * self.profile.as_ref().map_or(1., |p| p.width(progress));
        let coverage = |r:f64| (edge(r-distance)-edge(-r-distance))*cap_mask as f32;
        let line = coverage(radius);
        let extra = self.effects.outline.map_or(0., |(_, width)| width);
        let mut outer = if extra > 0. { coverage(radius+extra) } else { line };
        let mut border = [0.;3];
        if let Some((color,_)) = self.effects.outline {
            border = color.map(|c| c*(outer-line));
            let mut r = radius+extra;
            for &(color,width) in &self.effects.bands {
                r += width;
                let next = coverage(r);
                for i in 0..3 { border[i] += color[i]*(next-outer); }
                outer = next;
            }
        }
        let fill = self.fill.map_or(0., |_| {
            if self.effects.dash.is_some() || custom || !self.effects.bands.is_empty() {
                let signed = if inside { fill_d2.sqrt() } else { -fill_d2.sqrt() };
                edge(signed) * (1. - outer)
            } else {
                let signed = if inside { distance } else { -distance };
                edge(signed - radius - extra)
            }
        });
        if outer + fill <= 0. { return [0.; 4]; }
        let mut ink = self.fill.unwrap_or_default();
        if let Some(end) = self.effects.fill_end {
            let [a,b,c] = self.fill_axis;
            let amount = if self.effects.radial_fill {
                let [cx, cy, sx, sy] = self.radial;
                ((x-cx)*sx).hypot((y-cy)*sy)
            } else { x*a + y*b + c };
            ink = mix(ink, end, amount.clamp(0., 1.) as f32);
        }
        let color = self.effects.stroke_end.map_or(self.stroke, |end| mix(self.stroke, end, t as f32));
        if self.effects.outline.is_some() {
            let mut pixel = [0.; 4];
            for i in 0..3 {
                pixel[i] = ink[i]*fill + color[i]*line + border[i];
            }
            pixel[3] = outer + fill;
            return pixel;
        }
        [ink[0]*fill + color[0]*line, ink[1]*fill + color[1]*line,
         ink[2]*fill + color[2]*line, fill+line]
    }

    pub(crate) fn pixels(&self, [first,last,left,right]: [usize;4])
        -> impl Iterator<Item=(usize,[f32;4])> + Clone + '_ {
        let [side,raster,x0,y0] = self.grid;
        let [cos,sin] = self.angle;
        (first..last).flat_map(move |row| {
            let v = 1. - ((row+y0) as f64 + 0.5)/raster as f64 - self.center[1];
            (left..right).filter_map(move |col| {
                let u = ((col+x0) as f64 + 0.5)/raster as f64 - self.center[0];
                let p = self.sample((cos*u + sin*v)/self.scale[0], (-sin*u + cos*v)/self.scale[1]);
                (p[3] > 0.).then_some((row*side+col,p))
            })
        })
    }
}

#[cfg(test)]
mod stripe_tests {
    use super::*;

    fn path(phase: f64, fill: bool) -> PathPaint {
        let geometry: PenPath = serde_json::from_value(serde_json::json!({
            "closed":fill,"anchors":[{"point":[0,0.5]},{"point":[0.4,0.5]},
                {"point":[1,0.5]},{"point":[1,1]},{"point":[0,1]}]
        })).unwrap();
        let style = ShapeStyle {
            dimensions: [100.,100.], radius:0., stroke_width:4.,
            fill:[0.,1.,0.], stroke:[1.,0.,0.], filled:fill, rectangle:false,
        };
        PathPaint::prepare([100,100,0,0], [0.5,0.5,1.,0.,1.,1.], &style, &geometry,
            PathEffects { dash:Some([12.,18.,phase]), outline:Some(([0.,0.,1.],2.)),
                ..Default::default() }).0
    }

    #[test]
    fn centerline_and_border_follow_the_same_dash_across_nodes() {
        let p=path(0.,false);
        assert_eq!(p.sample(-10.,0.),[1.,0.,0.,1.]);
        assert_eq!(p.sample(-10.,3.),[0.,0.,1.,1.]);
        assert_eq!(p.sample(-5.,0.),[0.,0.,1.,1.]);
        assert_eq!(p.sample(0.,0.),[0.;4]);
        assert_eq!(path(10.,false).sample(0.,0.),[1.,0.,0.,1.]);
    }

    #[test]
    fn tips_corners_and_nested_bands() {
        let mut p=path(0.,false);
        p.effects.cap=Cap::Butt;
        assert_eq!(p.sample(-37.,0.),[0.;4]);
        p.effects.cap=Cap::Square;
        assert_eq!(p.sample(-35.,3.),[0.,0.,1.,1.]);
        p.effects.cap=Cap::Round;
        assert_eq!(p.sample(-34.5,3.5),[0.;4]);
        p.effects.dash=None;
        p.effects.join=Join::Bevel;
        assert_eq!(p.sample(53.,-3.),[0.;4]);
        p.effects.join=Join::Miter;
        assert_eq!(p.sample(53.,-3.),[0.,0.,1.,1.]);
        p.effects.join=Join::Round;
        assert_eq!(p.sample(53.4,-3.4),[0.;4]);
        p.effects.bands.push(([0.,1.,0.],1.));
        assert_eq!(p.sample(0.,4.5),[0.,1.,0.,1.]);
    }

    #[test]
    fn radial_gradient_uses_path_bounds_independent_of_stroke_padding() {
        let mut p=path(0.,true);
        p.effects.radial_fill=true;
        p.effects.fill_end=Some([1.,0.,0.]);
        assert_eq!(p.sample(0.,25.),[0.,1.,0.,1.]);
        assert_eq!(p.sample(25.,25.),[0.5,0.5,0.,1.]);
        assert_eq!(p.sample(0.,12.5),p.sample(-25.,25.));
    }

    #[test]
    fn gaps_do_not_cut_holes_into_a_closed_fill() {
        let p=path(0.,true);
        assert_eq!(p.sample(0.,1.),[0.,1.,0.,1.]);
        assert_eq!(p.sample(0.,-1.),[0.;4]);
    }
}
