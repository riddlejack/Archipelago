"""Names that reach a shader as they stand must not be words WGSL keeps for itself: WebGL draws them all the same, WebGPU draws nothing."""

import re
from pathlib import Path

SRC = Path(__file__).parent.parent / "viewer" / "src"
KEPT = set("""alias break case const const_assert continue continuing default diagnostic discard else enable false fn for if let loop override requires return struct
switch true var while NULL Self abstract active alignas alignof as asm asm_fragment async attribute auto await become cast catch class co_await co_return co_yield
coherent column_major common compile compile_fragment concept const_cast consteval constexpr constinit crate debugger decltype delete demote demote_to_helper do
dynamic_cast enum explicit export extends extern external fallthrough filter final finally friend from fxgroup get goto groupshared highp impl implements import
inline instanceof interface layout lowp macro macro_rules match mediump meta mod module move mut mutable namespace new nil noexcept noinline nointerpolation
non_coherent noncoherent noperspective null nullptr of operator package packoffset partial pass patch pixelfragment precise precision premerge priv protected pub
public readonly ref regardless register reinterpret_cast require resource restrict self set shared sizeof smooth snorm static static_assert static_cast std subroutine
super target template this thread_local throw trait try type typedef typeid typename typeof union unless unorm unsafe unsized use using varying virtual volatile wgsl
where with writeonly yield""".split())


def test_no_attribute_or_property_has_a_reserved_name():
    bad = []
    for f in sorted(SRC.glob("*.ts")):
        s = f.read_text()
        names = re.findall(r"(?:\battribute|\bsetAttribute)\(\s*'(\w+)'", s) + re.findall(r"\b(?:property|toVar|toVarying)\((?:'\w+',\s*)?'(\w+)'", s)
        bad += [f"{f.name}: {n}" for n in names if n in KEPT]
    assert not bad, bad
