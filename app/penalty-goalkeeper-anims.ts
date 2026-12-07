import * as THREE from 'three'

export type KeeperAnimName =
  | 'idle'
  | 'ready'
  | 'dive_left'
  | 'dive_right'
  | 'jump'
  | 'catch'
  | 'save'
  | 'recovery'

type PoseMap = Record<string, [number, number, number]>

const POSES: Record<KeeperAnimName, PoseMap> = {
  idle: {
    'mixamorig:Hips': [0, 0, 0],
    'mixamorig:Spine': [6, 0, 0],
    'mixamorig:LeftArm': [0, -14, -66],
    'mixamorig:RightArm': [0, 14, 66],
    'mixamorig:LeftForeArm': [0, -28, 0],
    'mixamorig:RightForeArm': [0, 28, 0],
    'mixamorig:LeftUpLeg': [-6, 0, 4],
    'mixamorig:RightUpLeg': [-6, 0, -4],
    'mixamorig:LeftLeg': [12, 0, 0],
    'mixamorig:RightLeg': [12, 0, 0]
  },
  ready: {
    'mixamorig:Hips': [0, 0, 0],
    'mixamorig:Spine': [18, 0, 0],
    'mixamorig:LeftArm': [12, -38, -46],
    'mixamorig:RightArm': [12, 38, 46],
    'mixamorig:LeftForeArm': [0, -68, 0],
    'mixamorig:RightForeArm': [0, 68, 0],
    'mixamorig:LeftUpLeg': [-28, 0, 8],
    'mixamorig:RightUpLeg': [-28, 0, -8],
    'mixamorig:LeftLeg': [48, 0, 0],
    'mixamorig:RightLeg': [48, 0, 0]
  },
  dive_left: {
    'mixamorig:Hips': [6, 12, -74],
    'mixamorig:Spine': [8, 0, -14],
    'mixamorig:LeftArm': [10, -18, 32],
    'mixamorig:RightArm': [10, 18, 128],
    'mixamorig:LeftForeArm': [0, -12, 0],
    'mixamorig:RightForeArm': [0, 12, 0],
    'mixamorig:LeftUpLeg': [-10, 0, 12],
    'mixamorig:RightUpLeg': [12, 0, -16],
    'mixamorig:LeftLeg': [18, 0, 0],
    'mixamorig:RightLeg': [10, 0, 0]
  },
  dive_right: {
    'mixamorig:Hips': [6, -12, 74],
    'mixamorig:Spine': [8, 0, 14],
    'mixamorig:LeftArm': [10, -18, -128],
    'mixamorig:RightArm': [10, 18, -32],
    'mixamorig:LeftForeArm': [0, -12, 0],
    'mixamorig:RightForeArm': [0, 12, 0],
    'mixamorig:LeftUpLeg': [12, 0, 16],
    'mixamorig:RightUpLeg': [-10, 0, -12],
    'mixamorig:LeftLeg': [10, 0, 0],
    'mixamorig:RightLeg': [18, 0, 0]
  },
  jump: {
    'mixamorig:Hips': [0, 0, 0],
    'mixamorig:Spine': [-6, 0, 0],
    'mixamorig:LeftArm': [0, -24, 52],
    'mixamorig:RightArm': [0, 24, -52],
    'mixamorig:LeftForeArm': [0, -18, 0],
    'mixamorig:RightForeArm': [0, 18, 0],
    'mixamorig:LeftUpLeg': [-22, 0, 6],
    'mixamorig:RightUpLeg': [-22, 0, -6],
    'mixamorig:LeftLeg': [34, 0, 0],
    'mixamorig:RightLeg': [34, 0, 0]
  },
  catch: {
    'mixamorig:Hips': [0, 0, 0],
    'mixamorig:Spine': [20, 0, 0],
    'mixamorig:LeftArm': [10, -62, -22],
    'mixamorig:RightArm': [10, 62, 22],
    'mixamorig:LeftForeArm': [0, -48, 0],
    'mixamorig:RightForeArm': [0, 48, 0],
    'mixamorig:LeftUpLeg': [-22, 0, 6],
    'mixamorig:RightUpLeg': [-22, 0, -6],
    'mixamorig:LeftLeg': [38, 0, 0],
    'mixamorig:RightLeg': [38, 0, 0]
  },
  save: {
    'mixamorig:Hips': [0, 14, 0],
    'mixamorig:Spine': [-6, 10, 0],
    'mixamorig:LeftArm': [0, -30, 38],
    'mixamorig:RightArm': [0, 30, -38],
    'mixamorig:LeftForeArm': [0, -22, 0],
    'mixamorig:RightForeArm': [0, 22, 0],
    'mixamorig:LeftUpLeg': [-10, 0, 8],
    'mixamorig:RightUpLeg': [-10, 0, -8],
    'mixamorig:LeftLeg': [18, 0, 0],
    'mixamorig:RightLeg': [18, 0, 0]
  },
  recovery: {
    'mixamorig:Hips': [4, 0, 14],
    'mixamorig:Spine': [16, 0, 0],
    'mixamorig:LeftArm': [8, -32, -50],
    'mixamorig:RightArm': [8, 32, 50],
    'mixamorig:LeftForeArm': [0, -56, 0],
    'mixamorig:RightForeArm': [0, 56, 0],
    'mixamorig:LeftUpLeg': [-24, 0, 7],
    'mixamorig:RightUpLeg': [-24, 0, -7],
    'mixamorig:LeftLeg': [40, 0, 0],
    'mixamorig:RightLeg': [40, 0, 0]
  }
}

/**
 * Direct skeletal bone controller for the Mixamo rig in goalkeeper.glb.
 * Smoothly slerps bone quaternions between all 8 goalkeeper states.
 */
export class KeeperRigController {
  private bones = new Map<string, THREE.Bone>()
  private currentAnim: KeeperAnimName = 'ready'
  private elapsed = 0
  private tmpEuler = new THREE.Euler()
  private tmpQuat = new THREE.Quaternion()

  constructor(root: THREE.Object3D) {
    const registerBone = (bone: THREE.Bone) => {
      const normalized = bone.name.replace(/[^a-zA-Z0-9]/g, '')
      if (normalized) {
        this.bones.set(normalized, bone)
      }
    }
    root.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        registerBone(obj as THREE.Bone)
      }
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        for (const bone of (obj as THREE.SkinnedMesh).skeleton.bones) {
          registerBone(bone)
        }
      }
    })
    // Snap immediately to ready pose on initial mount (no T-pose flash)
    this.applyPose(1)
  }

  public setState(next: KeeperAnimName): void {
    this.currentAnim = next
  }

  public update(dt: number): void {
    this.elapsed += dt
    const speed =
      this.currentAnim === 'dive_left' ||
      this.currentAnim === 'dive_right' ||
      this.currentAnim === 'jump' ||
      this.currentAnim === 'catch'
        ? 14
        : 8
    this.applyPose(Math.min(1, dt * speed))
  }

  private applyPose(alpha: number): void {
    const pose = POSES[this.currentAnim]
    const breathe =
      this.currentAnim === 'ready' || this.currentAnim === 'idle'
        ? Math.sin(this.elapsed * 3.2) * 2.5
        : 0

    for (const [boneName, [rx, ry, rz]] of Object.entries(pose)) {
      const bone = this.bones.get(boneName.replace(/[^a-zA-Z0-9]/g, ''))
      if (!bone) continue
      const extraX = boneName === 'mixamorig:Spine' ? breathe : 0
      this.tmpEuler.set(
        THREE.MathUtils.degToRad(rx + extraX),
        THREE.MathUtils.degToRad(ry),
        THREE.MathUtils.degToRad(rz),
        'XYZ'
      )
      this.tmpQuat.setFromEuler(this.tmpEuler)
      if (alpha >= 1) {
        bone.quaternion.copy(this.tmpQuat)
      } else {
        bone.quaternion.slerp(this.tmpQuat, alpha)
      }
    }
  }
}
