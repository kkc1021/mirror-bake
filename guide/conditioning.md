# Hold a collapsed or ill-conditioned frame

Lookup: mbhold

For this tool, the volume score is abs(det A) divided by the cube of the longest column length. Zero length or a score at or below 1e-10 yields HOLD. This conservative, scale-invariant heuristic can refuse valid but highly anisotropic transforms. It is a project policy, not a glTF validity rule. A tiny uniform scale alone does not trip it.

Do not guess a winding or invert the normal matrix on a held instance. Inspect the transform chain and intended geometry. Correct the source or bake with a separately validated numerical method. A score above the cutoff is not a certification of numerical accuracy.
