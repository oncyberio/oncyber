// The image models the pipeline calls, by their ids on the hosted model
// service. One place, so a newer model is a one-line change.
export const MODELS = {
    // Text to image: reference pictures, hotspot atlases, decals.
    image: "google/nano-banana-3",
    // Image plus instruction to image: a layout turned into a material, a
    // base colour turned into its roughness.
    edit: "google/nano-banana-3/edit",
    // Picture to pixel-aligned maps: metric_depth, surface_normals,
    // instance_segmentation.
    perception: "google/nano-banana-3/dense-perception",
    // Picture to an inpainted background plus transparent foreground layers.
    layers: "google/nano-banana-3/layer-decomposition",
};
