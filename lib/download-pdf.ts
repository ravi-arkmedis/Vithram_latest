'use client'

/**
 * Renders a DOM node to a PDF and triggers a direct file download — no native
 * browser print dialog is opened.
 *
 * Uses html2canvas-pro (a drop-in fork of html2canvas) instead of the stock
 * html2canvas package because this app's Tailwind v4 theme resolves computed
 * colors to modern CSS Color 4 functions (oklch()/oklab()/lab()/lch()) in
 * current browsers, and the original html2canvas cannot parse those —
 * it throws `Attempting to parse an unsupported color function "lab"` and
 * the download silently fails. html2canvas-pro adds native support for
 * these color functions while keeping the same API.
 */




// export async function downloadElementAsPdf(node: HTMLElement, filename: string): Promise<void> {
//   const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
//     import('html2canvas-pro'),
//     import('jspdf'),
//   ])

//   // const canvas = await html2canvas(node, {
//   //   scale: 2,
//   //   useCORS: true,
//   //   backgroundColor: '#ffffff',
//   // })

//   const canvas = await html2canvas(node, {
//   scale: 2,
//   useCORS: true,
//   backgroundColor: '#ffffff',
//   width: node.scrollWidth,
//   height: node.scrollHeight,
//   windowWidth: node.scrollWidth,
//   windowHeight: node.scrollHeight,
//   scrollX: 0,
//   scrollY: 0,
// })

//   const imgData = canvas.toDataURL('image/png')
//   const pdf = new jsPDF({
//     orientation: canvas.width >= canvas.height ? 'landscape' : 'portrait',
//     unit: 'px',
//     format: [canvas.width, canvas.height],
//   })
//   pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height)
//   pdf.save(filename)
// }
















export async function downloadElementAsPdf(node: HTMLElement, filename: string): Promise<void> {
  const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ])

  const fullWidth = node.scrollWidth
  const fullHeight = node.scrollHeight

  // Clone into an off-screen, unclipped wrapper so any scroll/overflow
  // container the node is sitting in (modal body, data-print-area) can't
  // cut off wide tables during capture.
  const wrapper = document.createElement('div')
  wrapper.style.position = 'fixed'
  wrapper.style.top = '0'
  wrapper.style.left = '-99999px'
  wrapper.style.width = `${fullWidth}px`
  wrapper.style.height = `${fullHeight}px`
  wrapper.style.overflow = 'visible'
  wrapper.style.background = '#ffffff'

  const clone = node.cloneNode(true) as HTMLElement
  clone.style.overflow = 'visible'
  clone.style.maxHeight = 'none'
  clone.style.height = 'auto'
  clone.style.width = `${fullWidth}px`

  wrapper.appendChild(clone)
  document.body.appendChild(wrapper)

  try {
    const canvas = await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      width: fullWidth,
      height: fullHeight,
      windowWidth: fullWidth,
      windowHeight: fullHeight,
    })

    // const imgData = canvas.toDataURL('image/png')
    // const pdf = new jsPDF({
    //   orientation: canvas.width >= canvas.height ? 'landscape' : 'portrait',
    //   unit: 'px',
    //   format: [canvas.width, canvas.height],
    // })
    // pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height)
    // pdf.save(filename)
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
const pageWidth = pdf.internal.pageSize.getWidth() // 210
const pageHeight = pdf.internal.pageSize.getHeight() // 297

// Canvas pixels that fit on one A4 page when the canvas is scaled to page width
const sliceHeightPx = Math.floor((pageHeight * canvas.width) / pageWidth)

let offsetPx = 0
let pageIndex = 0

while (offsetPx < canvas.height) {
  const currentSlicePx = Math.min(sliceHeightPx, canvas.height - offsetPx)

  const pageCanvas = document.createElement('canvas')
  pageCanvas.width = canvas.width
  pageCanvas.height = currentSlicePx

  const ctx = pageCanvas.getContext('2d')
  if (!ctx) throw new Error('Could not create PDF page canvas')

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height)
  ctx.drawImage(
    canvas,
    0, offsetPx, canvas.width, currentSlicePx, // source slice
    0, 0, canvas.width, currentSlicePx,        // destination
  )

  if (pageIndex > 0) pdf.addPage()

  pdf.addImage(
    pageCanvas.toDataURL('image/png'),
    'PNG',
    0,
    0,
    pageWidth,
    (currentSlicePx * pageWidth) / canvas.width,
  )

  offsetPx += currentSlicePx
  pageIndex += 1
}

pdf.save(filename)
  } finally {
    document.body.removeChild(wrapper)
  }
}