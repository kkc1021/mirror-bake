# Carry a normal map through the reflection

Lookup: mbtangentframe

This rule assumes a usable orthonormal input tangent frame and unchanged UVs. For a nonsingular world linear transform A, use normalize(inverseTranspose(A) N) for the normal, and normalize(A T) for the tangent direction. Remove any numerical drift along the new normal first. For stored glTF TANGENT.w, multiply the original sign by sign(det A). Do not force every mirrored result to -1. Reconstruct B as w times cross(N,T).

A shear can change angles. The reconstructed unit B need only point into the correct half-plane relative to A B. A missing input tangent has no w to edit. If the material needs a new basis, generate it on the baked geometry using the correct UV set. Swapping triangle order alone does not fix w.
