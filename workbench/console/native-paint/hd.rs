use std::io;
fn main() {
    if let Err(error) = arachne_paint::run_material_previews(io::stdin().lock(), io::BufWriter::new(io::stdout().lock())) {
        eprintln!("{error}");
        std::process::exit(1)
    }
}
