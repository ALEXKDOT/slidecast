import {useEffect, useRef, useState} from 'react';

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement;
}

export function useRoomFullscreen() {
  const room = useRef(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const onChange = () => setExpanded(fullscreenElement() === room.current);
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const onKey = event => {
      if (event.key === 'Escape' && !fullscreenElement()) setExpanded(false);
    };
    document.documentElement.classList.add('room-fullscreen');
    document.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.classList.remove('room-fullscreen');
      document.removeEventListener('keydown', onKey);
    };
  }, [expanded]);

  async function toggleFullscreen() {
    if (expanded) {
      if (fullscreenElement() === room.current) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        try { await exit.call(document); }
        catch { setExpanded(fullscreenElement() === room.current); }
      } else {
        setExpanded(false);
      }
      return;
    }
    // Apply the viewport layout even in embedded browsers that deny native fullscreen.
    setExpanded(true);
    const request = room.current.requestFullscreen || room.current.webkitRequestFullscreen;
    if (request) {
      try { await request.call(room.current); }
      catch { /* The viewport layout is already active. */ }
    }
  }

  return {room, expanded, toggleFullscreen};
}
