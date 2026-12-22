// An Image source for a drive file or thumbnail: the hub wants the Bearer token on every drive request.
export const authImageSource = (url: string, token: string) => ({uri: url, headers: {Authorization: 'Bearer ' + token}});
