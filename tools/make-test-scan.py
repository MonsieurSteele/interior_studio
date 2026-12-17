# Usage: pip install usd-core && python3 tools/make-test-scan.py /path/to/test-room.usdz
# Builds a RoomPlan-style parametric scan: named boxes under Arch/Object groups,
# binary crate (usdc) packed in a usdz, Y-up, metres.
import sys, math
from pxr import Usd, UsdGeom, Gf, UsdUtils, Sdf
out = sys.argv[1]
stage = Usd.Stage.CreateNew(out.replace('.usdz', '.usdc'))
UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
UsdGeom.SetStageMetersPerUnit(stage, 1.0)
root = UsdGeom.Xform.Define(stage, '/Room'); stage.SetDefaultPrim(root.GetPrim())
UsdGeom.Xform.Define(stage, '/Room/Parametric_grp')
UsdGeom.Xform.Define(stage, '/Room/Parametric_grp/Arch_grp')
UsdGeom.Xform.Define(stage, '/Room/Parametric_grp/Object_grp')

def cube_mesh(path, size):
    w, h, d = [s / 2 for s in size]
    m = UsdGeom.Mesh.Define(stage, path)
    pts = [(-w,-h,-d),(w,-h,-d),(w,h,-d),(-w,h,-d),(-w,-h,d),(w,-h,d),(w,h,d),(-w,h,d)]
    faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(3,7,6,2),(0,4,7,3),(1,2,6,5)]
    m.CreatePointsAttr([Gf.Vec3f(*p) for p in pts])
    m.CreateFaceVertexCountsAttr([4]*6)
    m.CreateFaceVertexIndicesAttr([i for f in faces for i in f])
    return m

def place(group, name, pos, yaw_deg, size):
    x = UsdGeom.Xform.Define(stage, f'{group}/{name}')
    x.AddTranslateOp().Set(Gf.Vec3d(*pos))
    x.AddRotateYOp().Set(yaw_deg)
    cube_mesh(f'{group}/{name}/{name}', size)

A = '/Room/Parametric_grp/Arch_grp'; O = '/Room/Parametric_grp/Object_grp'
# L-ish room 4.6 x 3.8, walls thin planes as RoomPlan does (depth 0)
W, D, H = 4.6, 3.8, 2.5
for g in ['Wall_grp','Door_grp','Window_grp','Floor_grp']: UsdGeom.Xform.Define(stage, f'{A}/{g}')
place(f'{A}/Wall_grp', 'Wall0', (0, H/2, -D/2), 0, (W, H, 0))
place(f'{A}/Wall_grp', 'Wall1', (0, H/2, D/2), 180, (W, H, 0))
place(f'{A}/Wall_grp', 'Wall2', (-W/2, H/2, 0), 90, (D, H, 0))
place(f'{A}/Wall_grp', 'Wall3', (W/2, H/2, 0), -90, (D, H, 0))
place(f'{A}/Door_grp', 'Door0', (W/2, 1.02, 1.1), -90, (0.84, 2.04, 0))
place(f'{A}/Window_grp', 'Window0', (0.4, 1.5, -D/2), 0, (1.4, 1.2, 0))
place(f'{A}/Floor_grp', 'Floor0', (0, 0, 0), 0, (W, 0, D))
for g in ['Sofa_grp','Table_grp','Chair_grp','Storage_grp','Bed_grp','Television_grp']: UsdGeom.Xform.Define(stage, f'{O}/{g}')
# sofa against back wall (+z), its +z points into the wall on purpose: importer should flip it
place(f'{O}/Sofa_grp', 'Sofa0', (0.2, 0.41, D/2 - 0.5), 0, (2.0, 0.82, 0.9))
place(f'{O}/Table_grp', 'Table0', (0.2, 0.21, 0.4), 0, (1.0, 0.42, 0.55))
place(f'{O}/Table_grp', 'Table1', (-1.5, 0.375, -1.2), 0, (1.2, 0.75, 0.8))
place(f'{O}/Chair_grp', 'Chair0', (-1.5, 0.43, -0.6), 0, (0.45, 0.86, 0.5))
place(f'{O}/Chair_grp', 'Chair1', (1.6, 0.42, 0.2), -70, (0.8, 0.84, 0.8))
place(f'{O}/Storage_grp', 'Storage0', (0.4, 0.35, -D/2 + 0.25), 0, (1.6, 0.7, 0.45))
place(f'{O}/Television_grp', 'Television0', (0.4, 1.05, -D/2 + 0.1), 0, (1.2, 0.7, 0.07))
stage.GetRootLayer().Save()
UsdUtils.CreateNewUsdzPackage(Sdf.AssetPath(out.replace('.usdz', '.usdc')), out)
print('ok', out)
