#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
for variant in base simd; do
    simd=
    feature=-simd128
    if [ "$variant" = simd ]; then
        simd=-msimd128
        feature=+simd128
    fi
    "${CXX:-clang++}" --target=wasm32 -std=c++17 -O3 -nostdlib \
        -fno-exceptions -fno-rtti $simd -Wl,--no-entry,--strip-all \
        -Wl,--export=input,--export=output,--export=near,--export=swept \
        -Wl,--export=many_near,--export=many_swept \
        contacts.cpp -o "build/cpp-$variant.wasm"
    "${RUSTC:-rustc}" --edition=2021 --target wasm32-unknown-unknown \
        --crate-type cdylib -O -C panic=abort -C strip=symbols \
        -C linker=wasm-ld -C target-feature="$feature" \
        contacts.rs -o "build/rust-$variant.wasm"
done
