export async function api(path, method = 'GET', data, options = {}) {
  const response = await fetch('/api' + path, {
    ...options,
    method,
    headers: { 'X-PodLab-Request': '1', ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  let body;
  try {
    body = await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('A API do PodLab está indisponível. Verifique a configuração do servidor e tente novamente.');
  }
  if (!response.ok) throw new Error(body?.error || 'Não foi possível concluir a ação.');
  return body;
}

export function uploadPodcast(id, metadata, files, onProgress) {
  return new Promise((resolve, reject) => {
    const payload = new FormData();
    payload.append('metadata', JSON.stringify(metadata));
    if (files.audio) payload.append('audio', files.audio);
    if (files.cover) payload.append('cover', files.cover);
    for (const file of files.attachments) payload.append('attachments', file);
    const request = new XMLHttpRequest();
    request.open(id ? 'PUT' : 'POST', '/api/admin/podcasts' + (id ? '/' + id : ''));
    request.setRequestHeader('X-PodLab-Request', '1');
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round(event.loaded * 100 / event.total));
    };
    request.onerror = () => reject(new Error('Conexão interrompida durante o envio.'));
    request.onload = () => {
      try {
        const result = JSON.parse(request.responseText);
        if (request.status >= 200 && request.status < 300) resolve(result);
        else reject(new Error(result.error || 'Falha no envio.'));
      } catch {
        reject(new Error('Resposta inesperada ao enviar os arquivos.'));
      }
    };
    request.send(payload);
  });
}
