// 把一张图片实时封装成最小的 glTF 2.0 平面模型（带贴图），供 model-viewer 直接展示。
// 这不是真正的体积 3D，而是“图片平面”模型，适合装备卡片/详情的 3D 旋转查看。
import { resolveUrl } from '../api/http'

const cache = new Map<string, string>()

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })
}

function loadImage(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height })
    img.onerror = () => reject(new Error('图片加载失败'))
    img.src = src
  })
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export async function imageToGltfUrl(imageUrl: string): Promise<string> {
  const resolved = imageUrl.startsWith('data:') ? imageUrl : resolveUrl(imageUrl)
  if (cache.has(resolved)) return cache.get(resolved)!

  const response = await fetch(resolved)
  if (!response.ok) throw new Error(`图片请求失败：${response.status}`)
  const blob = await response.blob()
  const dataUrl = await blobToDataUrl(blob)
  const { width, height } = await loadImage(dataUrl)

  const aspect = width > 0 && height > 0 ? width / height : 1
  const halfW = aspect / 2
  const halfH = 0.5

  // 4 个顶点：左下、右下、左上、右上（UV 垂直翻转，避免贴图倒置）
  const positions = new Float32Array([
    -halfW, -halfH, 0,
    halfW, -halfH, 0,
    -halfW, halfH, 0,
    halfW, halfH, 0,
  ])
  const normals = new Float32Array([
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
  ])
  const uvs = new Float32Array([
    0, 1, 1, 1, 0, 0, 1, 0,
  ])
  const indices = new Uint16Array([0, 1, 2, 2, 1, 3])

  const buffer = new Uint8Array(140)
  new Float32Array(buffer.buffer, 0, 12).set(positions)
  new Float32Array(buffer.buffer, 48, 12).set(normals)
  new Float32Array(buffer.buffer, 96, 8).set(uvs)
  new Uint16Array(buffer.buffer, 128, 6).set(indices)

  const gltf = {
    asset: { version: '2.0', generator: 'shukeyu-image-plane' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-halfW, -halfH, 0], max: [halfW, halfH, 0] },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 48, target: 34962 },
      { buffer: 0, byteOffset: 48, byteLength: 48, target: 34962 },
      { buffer: 0, byteOffset: 96, byteLength: 32, target: 34962 },
      { buffer: 0, byteOffset: 128, byteLength: 12, target: 34963 },
    ],
    buffers: [{ byteLength: 140, uri: `data:application/octet-stream;base64,${toBase64(buffer)}` }],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0,
          roughnessFactor: 1,
        },
        doubleSided: true,
      },
    ],
    textures: [{ source: 0 }],
    images: [{ uri: dataUrl }],
  }

  const url = URL.createObjectURL(new Blob([JSON.stringify(gltf)], { type: 'model/gltf+json' }))
  cache.set(resolved, url)
  return url
}