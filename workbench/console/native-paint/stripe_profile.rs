// SPDX-License-Identifier: GPL-3.0-only
//! The brush width follows material-space arc length, independent of flattening.
use serde::Deserialize;

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Kind { Diamond, Wave, Bead, Samples([u8; 32]) }

#[derive(Deserialize, Clone, Copy)]
pub(crate) struct Motif(Kind, u16, i16, u8);

impl Motif {
    pub fn valid(&self) -> bool {
        if let Kind::Samples(values) = self.0 {
            if values.iter().all(|x| *x==0) {return false;}
        }
        (4..=4096).contains(&self.1) && (-4096..=4096).contains(&self.2) && self.3 < 100
    }

    pub fn fit(self, length: f64, closed: bool) -> Profile {
        let repeats = length / f64::from(self.1);
        Profile {
            kind: self.0,
            cycles: if closed { repeats.round().max(1.) } else { repeats },
            phase: f64::from(self.2) / f64::from(self.1),
            floor: f64::from(self.3) / 100.,
        }
    }
}

pub(crate) struct Profile {
    kind: Kind,
    cycles: f64,
    phase: f64,
    floor: f64,
}
impl Profile {
    pub fn width(&self, t: f64) -> f64 {
        let x = 2. * (self.cycles * t + self.phase).rem_euclid(1.) - 1.;
        let ratio = match self.kind {
            Kind::Samples(values) => {
                let offset=(x+1.)*16.;
                let i=offset.floor() as usize;
                let a=f64::from(values[i%32]);
                let b=f64::from(values[(i+1)%32]);
                (a+(b-a)*offset.fract())/255.
            }
            Kind::Diamond => 1. - x.abs(),
            Kind::Wave => 0.5 + 0.5 * (x * std::f64::consts::PI).cos(),
            Kind::Bead => (1. - x*x).max(0.).sqrt(),
        };
        self.floor + (1. - self.floor) * ratio
    }
}

// A 32-column alpha silhouette becomes an editable, periodic width profile.
// Store no reference pixels, file handles, or paths in the project.
pub(crate) fn silhouette(alpha:&[u8])->Option<[u8;32]> {
    if alpha.len()!=32*128 {return None;}
    let mut sums=[0u32;32];
    for (i,&value) in alpha.iter().enumerate(){sums[i%32]+=u32::from(value);}
    let max=*sums.iter().max()?;
    if max==0||sums.iter().all(|&v|v==max){return None;}
    Some(sums.map(|v|((v*255+max/2)/max) as u8))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn closed_loop_has_no_width_jump_and_phase_wraps() {
        for k in [Kind::Diamond, Kind::Wave, Kind::Bead] {
            let p = Motif(k, 80, -20, 15).fit(310., true);
            assert_eq!(p.width(0.), p.width(1.));
            assert_eq!(p.width(0.0625), 0.15);
            assert_eq!(p.width(0.1875), 1.);
            assert_eq!(p.width(0.0625), p.width(0.3125));
        }
    }
}
