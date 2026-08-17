/**
 * Shared GLSL plumbing for the scene's hand-written materials.
 *
 * LOGARITHMIC DEPTH
 * -----------------
 * The renderer runs with `logarithmicDepthBuffer: true`, which makes three's
 * own materials write `gl_FragDepth` on a log scale. A custom ShaderMaterial
 * that does not include these chunks writes ordinary interpolated window z
 * instead — and both encodings share one depth buffer, so hand-written geometry
 * ends up comparing against built-in geometry with unrelated numbers.
 *
 * With a 0.2 m near plane, plain window z saturates to 1.0 within a few metres,
 * so every custom surface in the scene effectively sat at the far plane: the
 * exhaust plume was clipped by the tower standing *behind* it, and the planet
 * could not occlude its own atmosphere shell. Including these puts every
 * material on the same scale.
 *
 * `isPerspectiveMatrix()` lives in <common>, so the vertex side needs it too.
 * The fragment side does not, and is left out to avoid pulling three's helper
 * function names into shaders that define their own noise utilities.
 */

export const LOGDEPTH_PARS_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
`;

/** Must come after `gl_Position` is assigned. */
export const LOGDEPTH_VERT = /* glsl */ `
  #include <logdepthbuf_vertex>
`;

export const LOGDEPTH_PARS_FRAG = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
`;

/** Must be the first statement in `main()`. */
export const LOGDEPTH_FRAG = /* glsl */ `
  #include <logdepthbuf_fragment>
`;
