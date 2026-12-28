// The shared Change Photo pop-up and photo viewer, as Student Profile uses them.
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChangePhotoModal } from '@/components/modals/shared/ChangePhotoModal'
import { PhotoLightbox } from '@/components/PhotoLightbox'
import { renderUi } from '../../helpers/ui'

const onClose = vi.fn()
const onPhoto = vi.fn()
const getUserMedia = vi.fn()
const stopTrack = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  onPhoto.mockReset().mockResolvedValue(null)
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] })
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
})
afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

const open = () => renderUi(<ChangePhotoModal isOpen onClose={onClose} onPhoto={onPhoto} />)
const upload = (file: File) => fireEvent.change(screen.getByLabelText('Upload a photo'), { target: { files: [file] } })
const png = (size = 10) => new File([new Uint8Array(size)], 'a.png', { type: 'image/png' })

describe('ChangePhotoModal', () => {
  it('offers Take Photo and Upload Photo', () => {
    open()
    expect(screen.getByRole('button', { name: /Take Photo/ })).toBeInTheDocument()
    expect(screen.getByText('Upload Photo')).toBeInTheDocument()
  })

  it('refuses the wrong type, an empty file and one over 2 MB', () => {
    open()
    upload(new File(['x'], 'a.pdf', { type: 'application/pdf' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Photo must be a JPG or PNG image.')
    upload(png(0))
    expect(screen.getByRole('alert')).toHaveTextContent('Photo must be 2 MB or smaller.')
    upload(png(2 * 1024 * 1024 + 1))
    expect(screen.getByRole('alert')).toHaveTextContent('Photo must be 2 MB or smaller.')
    expect(onPhoto).not.toHaveBeenCalled()
  })

  it('saves a valid photo', async () => {
    open()
    const file = png()
    upload(file)
    expect(onPhoto).toHaveBeenCalledWith(file)
    expect(await screen.findByText('Photo Updated!')).toBeInTheDocument()
  })

  it('shows why a save failed, then lets the user try again', async () => {
    onPhoto.mockRejectedValueOnce(new Error('No application linked to this student.'))
    const { user } = open()
    upload(png())
    expect(await screen.findByText("Couldn't Save Photo")).toBeInTheDocument()
    expect(screen.getByText('No application linked to this student.')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button').at(-1) as HTMLElement)
    upload(png())
    expect(await screen.findByText('Photo Updated!')).toBeInTheDocument()
  })

  it('takes a photo: Capture, Retake, then Use Photo', async () => {
    const drawImage = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,x')
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => cb(new Blob(['x'], { type: 'image/jpeg' })))
    const { user } = open()
    const capture = async () => {
      expect(screen.getByRole('button', { name: /Capture/ })).toBeDisabled()
      const video = screen.getByLabelText('Camera preview')
      Object.defineProperties(video, { videoWidth: { value: 800 }, videoHeight: { value: 600 } })
      fireEvent.loadedMetadata(video)
      await user.click(screen.getByRole('button', { name: /Capture/ }))
      expect(screen.getByAltText('Captured profile')).toBeInTheDocument()
    }
    await user.click(screen.getByRole('button', { name: /Take Photo/ }))
    await capture()
    await user.click(screen.getByRole('button', { name: /Retake/ }))
    await capture()
    await user.click(screen.getByRole('button', { name: /Use Photo/ }))
    expect(onPhoto).toHaveBeenCalledWith(expect.objectContaining({ name: 'photo.jpg', type: 'image/jpeg' }))
    expect(await screen.findByText('Photo Updated!')).toBeInTheDocument()
  })

  it.each([
    ['NotAllowedError', /Camera access is blocked/],
    ['NotFoundError', /No camera was found/],
    ['NotReadableError', /being used by another app/],
  ])('camera %s: says why, with Try Again and Upload Photo', async (name, message) => {
    getUserMedia.mockRejectedValueOnce(new DOMException('x', name))
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Take Photo/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByText('Upload Photo')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/ }))
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText('Camera preview')).toBeInTheDocument()
  })

  it('switches the camera off when closed', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Take Photo/ }))
    await waitFor(() => expect((screen.getByLabelText('Camera preview') as HTMLVideoElement).srcObject).toBeTruthy())
    expect(stopTrack).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(stopTrack).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('PhotoLightbox', () => {
  const view = () => renderUi(<PhotoLightbox src="/p.png" name="Kato Samuel" subtitle="ST1 · BSc IT" onClose={onClose} />)

  it('shows the photo with its caption, and closes with ✕ or Escape', async () => {
    const { user } = view()
    expect(screen.getByAltText('Photo of Kato Samuel')).toHaveAttribute('src', '/p.png')
    expect(screen.getByText('ST1 · BSc IT')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close photo' }))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('says so when the photo can\'t be loaded', () => {
    view()
    fireEvent.error(screen.getByAltText('Photo of Kato Samuel'))
    expect(screen.getByRole('status')).toHaveTextContent('This photo couldn’t be loaded.')
  })
})
