import React, { useState, useRef, useEffect } from 'react';
import { EditorTool, Resolution, ProcessingStatus, UserState, UserProfile } from './types';
import { Icons } from './components/Icon';
import { fileToBase64, loadImage, resizeImage, getResolutionDimensions } from './services/imageUtils';
import { magicEditImage } from './services/geminiService';
import PaymentModal from './components/PaymentModal';
import { AuthScreen } from './components/AuthScreen';

const DB_KEY = 'pixelPerfect_db';
const SESSION_KEY = 'pixelPerfect_session';

const App: React.FC = () => {
  // Application State
  const [image, setImage] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [activeTool, setActiveTool] = useState<EditorTool>(EditorTool.NONE);
  const [status, setStatus] = useState<ProcessingStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  
  // Canvas State for Drawing/Cropping
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  
  // Auth & User State
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [userState, setUserState] = useState<UserState | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  // Payment State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [pendingResolution, setPendingResolution] = useState<Resolution | null>(null);
  const [paymentType, setPaymentType] = useState<'single' | 'monthly' | 'yearly'>('single');

  // --- Auth Logic ---
  useEffect(() => {
    // Check for active session
    const session = localStorage.getItem(SESSION_KEY);
    if (session) {
      const profile = JSON.parse(session);
      loginUser(profile.email, profile.name);
    }
    setIsAuthChecking(false);
  }, []);

  const loginUser = (email: string, name: string) => {
    const profile: UserProfile = { email, name };
    setCurrentUser(profile);
    localStorage.setItem(SESSION_KEY, JSON.stringify(profile));

    // Load or Init User DB
    const db = JSON.parse(localStorage.getItem(DB_KEY) || '{}');
    if (!db[email]) {
      // New User
      const newUser: UserState = {
        email,
        isPremium: false,
        hasUsedFreeTrial: false,
        purchasedResolutions: []
      };
      db[email] = newUser;
      localStorage.setItem(DB_KEY, JSON.stringify(db));
      setUserState(newUser);
    } else {
      // Existing User
      setUserState(db[email]);
    }
  };

  const updateUserState = (updates: Partial<UserState>) => {
    if (!currentUser || !userState) return;
    
    const newState = { ...userState, ...updates };
    setUserState(newState);
    
    // Save to DB
    const db = JSON.parse(localStorage.getItem(DB_KEY) || '{}');
    db[currentUser.email] = newState;
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  };

  const handleLogout = () => {
    localStorage.removeItem(SESSION_KEY);
    setCurrentUser(null);
    setUserState(null);
    setImage(null);
    setHistory([]);
  };

  // --- Image Logic ---
  useEffect(() => {
    if (image && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      loadImage(image).then((img) => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx?.drawImage(img, 0, 0);
      });
    }
  }, [image]);

  const addToHistory = (newImage: string) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newImage);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    setImage(newImage);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      try {
        const base64 = await fileToBase64(e.target.files[0]);
        setHistory([base64]);
        setHistoryIndex(0);
        setImage(base64);
      } catch (err) {
        console.error("Upload failed", err);
      }
    }
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      setHistoryIndex(historyIndex - 1);
      setImage(history[historyIndex - 1]);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      setHistoryIndex(historyIndex + 1);
      setImage(history[historyIndex + 1]);
    }
  };

  // --- Drawing Logic ---
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (activeTool !== EditorTool.DRAW) return;
    setIsDrawing(true);
    draw(e);
  };

  const stopDrawing = () => {
    if (activeTool !== EditorTool.DRAW || !isDrawing) return;
    setIsDrawing(false);
    if (canvasRef.current) {
      addToHistory(canvasRef.current.toDataURL());
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) ctx.beginPath(); 
    }
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing || activeTool !== EditorTool.DRAW || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    let clientX, clientY;
    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }

    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;

    ctx.lineWidth = 5 * scaleX; 
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'red'; 

    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  // --- Gemini Magic Logic ---
  const handleMagicAction = async () => {
    if (!image || !prompt) return;
    
    setStatus('processing');
    setErrorMessage(null);

    let type: 'remove' | 'add' | 'enhance' = 'enhance';
    if (activeTool === EditorTool.MAGIC_REMOVE) type = 'remove';
    if (activeTool === EditorTool.MAGIC_ADD) type = 'add';
    if (activeTool === EditorTool.ENHANCE) type = 'enhance';

    try {
      const resultImage = await magicEditImage(image, prompt, type);
      addToHistory(resultImage);
      setStatus('success');
      setPrompt('');
      if (type !== 'enhance') setActiveTool(EditorTool.NONE);
    } catch (err) {
      console.error(err);
      setErrorMessage("Failed to process image. Please try again.");
      setStatus('error');
    }
  };

  // --- Download Logic ---
  const initiateDownload = (res: Resolution) => {
    if (!userState) return;

    setPendingResolution(res);
    setPaymentType('single');
    
    // Logic for payment check
    const isFree = res === Resolution.RES_480P || res === Resolution.RES_540P;
    const is4K = res === Resolution.RES_4K;
    
    if (userState.isPremium) {
      processDownload(res);
      return;
    }

    if (isFree) {
      processDownload(res);
      return;
    }
    
    // Free 4K trial logic
    if (is4K && !userState.hasUsedFreeTrial && !userState.isPremium) {
      // Consume Free Trial
      updateUserState({ hasUsedFreeTrial: true });
      processDownload(res);
      alert("You have used your ONE free 4K Ultra download! Future downloads will require payment.");
      return;
    }

    // Must pay
    setShowPaymentModal(true);
  };

  const openSubscription = (type: 'monthly' | 'yearly') => {
    setPendingResolution(Resolution.RES_4K); // Just a placeholder
    setPaymentType(type);
    setShowPaymentModal(true);
  };

  const handlePaymentSuccess = () => {
    setShowPaymentModal(false);
    
    if (paymentType === 'monthly' || paymentType === 'yearly') {
      updateUserState({ isPremium: true });
      alert("Premium Subscription Activated! Enjoy unlimited downloads.");
    } else if (pendingResolution) {
       // Single purchase success
       processDownload(pendingResolution);
    }
  };

  const processDownload = async (res: Resolution) => {
    if (!image) return;
    try {
      setStatus('processing');
      const imgObj = await loadImage(image);
      const dims = getResolutionDimensions(res, imgObj.width / imgObj.height);
      const resized = await resizeImage(image, dims.width, dims.height);
      
      const link = document.createElement('a');
      link.download = `pixelperfect-${res}-${Date.now()}.jpg`;
      link.href = resized;
      link.click();
      setStatus('idle');
    } catch (e) {
      setStatus('error');
      setErrorMessage("Error preparing download");
    }
  };

  const renderToolbar = () => (
    <div className="flex flex-col gap-2 p-4 bg-gray-900 border-r border-gray-800 w-20 items-center h-full z-10">
      <div className="mb-4 text-blue-500 font-bold text-xs text-center tracking-widest">TOOLS</div>
      
      <button 
        onClick={() => setActiveTool(EditorTool.CROP)}
        className={`p-3 rounded-xl transition-all ${activeTool === EditorTool.CROP ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800'}`}
        title="Crop"
      >
        <Icons.Crop size={24} />
      </button>

      <button 
        onClick={() => setActiveTool(EditorTool.DRAW)}
        className={`p-3 rounded-xl transition-all ${activeTool === EditorTool.DRAW ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800'}`}
        title="Draw"
      >
        <Icons.Draw size={24} />
      </button>

      <div className="h-px w-full bg-gray-800 my-2"></div>

      <button 
        onClick={() => setActiveTool(EditorTool.MAGIC_REMOVE)}
        className={`p-3 rounded-xl transition-all ${activeTool === EditorTool.MAGIC_REMOVE ? 'bg-purple-600 text-white shadow-[0_0_15px_rgba(147,51,234,0.5)]' : 'text-gray-400 hover:bg-gray-800'}`}
        title="Magic Remove"
      >
        <Icons.Magic size={24} />
      </button>

      <button 
        onClick={() => setActiveTool(EditorTool.MAGIC_ADD)}
        className={`p-3 rounded-xl transition-all ${activeTool === EditorTool.MAGIC_ADD ? 'bg-pink-600 text-white shadow-[0_0_15px_rgba(219,39,119,0.5)]' : 'text-gray-400 hover:bg-gray-800'}`}
        title="Magic Add"
      >
        <Icons.Image size={24} />
      </button>

      <button 
        onClick={() => setActiveTool(EditorTool.ENHANCE)}
        className={`p-3 rounded-xl transition-all ${activeTool === EditorTool.ENHANCE ? 'bg-yellow-500 text-white shadow-[0_0_15px_rgba(234,179,8,0.5)]' : 'text-gray-400 hover:bg-gray-800'}`}
        title="Enhance"
      >
        <Icons.Enhance size={24} />
      </button>
    </div>
  );

  if (isAuthChecking) return null;

  if (!currentUser) {
    return <AuthScreen onLogin={loginUser} />;
  }

  return (
    <div className="flex h-screen bg-gray-950 font-sans text-gray-100 overflow-hidden relative">
      <PaymentModal 
        isOpen={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        onConfirm={handlePaymentSuccess}
        resolution={pendingResolution || Resolution.RES_720P}
        isMonthly={paymentType === 'monthly'}
        isYearly={paymentType === 'yearly'}
      />

      {/* Sidebar / Toolbar */}
      {image && renderToolbar()}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col relative">
        {/* Header */}
        <header className="h-16 border-b border-gray-800 flex items-center justify-between px-6 bg-gray-950/50 backdrop-blur-md z-20">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-gradient-to-tr from-blue-500 to-purple-500 rounded-lg flex items-center justify-center">
              <Icons.Magic className="text-white" size={18} />
            </div>
            <div className="flex flex-col">
              <h1 className="font-bold text-xl tracking-tight text-white leading-none">PixelPerfect</h1>
              <p className="text-[10px] text-gray-400 font-medium uppercase tracking-wider mt-0.5">Dev: Nabeel Ahmad</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* User Info & Logout */}
            <div className="flex items-center gap-3 mr-4">
              <div className="text-right hidden sm:block">
                <p className="text-sm font-bold text-white leading-none">{currentUser.name}</p>
                <p className="text-[10px] text-gray-500">{currentUser.email}</p>
              </div>
              <button 
                onClick={handleLogout}
                className="text-xs text-red-400 hover:text-red-300 border border-red-900/50 px-2 py-1 rounded bg-red-900/10"
              >
                Logout
              </button>
            </div>

            {/* Premium Upsell */}
             <div 
               className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-900 border border-gray-800 text-sm cursor-pointer hover:border-yellow-500/50 transition-colors group relative"
             >
               {userState?.isPremium ? <Icons.Premium size={16} className="text-yellow-500" /> : <Icons.Lock size={16} className="text-gray-500" />}
               <span className={userState?.isPremium ? "text-yellow-500 font-medium" : "text-gray-400 group-hover:text-yellow-500 transition-colors"}>
                 {userState?.isPremium ? "Premium Active" : "Go Premium"}
               </span>
               
               {/* Dropdown for Premium Plans */}
               {!userState?.isPremium && (
                 <div className="absolute top-full right-0 mt-2 w-64 bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-4 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
                   <h3 className="text-white font-bold mb-2">Upgrade to Pro</h3>
                   <div className="space-y-2">
                     <button onClick={() => openSubscription('monthly')} className="w-full bg-gray-800 hover:bg-gray-700 p-2 rounded-lg flex justify-between items-center text-sm">
                       <span>Monthly</span>
                       <span className="text-green-400 font-bold">$30</span>
                     </button>
                     <button onClick={() => openSubscription('yearly')} className="w-full bg-gradient-to-r from-yellow-600 to-yellow-500 hover:from-yellow-500 hover:to-yellow-400 text-white p-2 rounded-lg flex justify-between items-center text-sm shadow-lg">
                       <span className="font-bold">Yearly (Save)</span>
                       <span className="font-bold">$300</span>
                     </button>
                   </div>
                 </div>
               )}
             </div>

            {image && (
              <>
                <div className="h-6 w-px bg-gray-800 mx-2"></div>
                <button onClick={handleUndo} disabled={historyIndex <= 0} className="p-2 hover:bg-gray-800 rounded-lg disabled:opacity-30">
                  <Icons.Undo size={20} />
                </button>
                <button onClick={handleRedo} disabled={historyIndex >= history.length - 1} className="p-2 hover:bg-gray-800 rounded-lg disabled:opacity-30">
                  <Icons.Redo size={20} />
                </button>
                <button 
                  onClick={() => setImage(null)}
                  className="bg-red-500/10 text-red-400 hover:bg-red-500/20 px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  Close
                </button>
              </>
            )}
          </div>
        </header>

        {/* Editor Canvas / Upload State */}
        <div className="flex-1 overflow-hidden relative bg-gray-900 flex items-center justify-center p-8">
          {!image ? (
            <div className="text-center max-w-lg">
              <div className="border-2 border-dashed border-gray-700 rounded-3xl p-12 bg-gray-950 hover:bg-gray-900 hover:border-blue-500/50 transition-all group">
                <div className="w-20 h-20 bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform">
                  <Icons.Upload className="text-blue-500" size={40} />
                </div>
                <h2 className="text-2xl font-bold mb-2">Upload Photo</h2>
                <p className="text-gray-400 mb-8">Drag & drop or click to upload. Supports JPG, PNG, WEBP.</p>
                <label className="inline-block bg-blue-600 hover:bg-blue-500 text-white font-semibold px-8 py-3 rounded-full cursor-pointer transition-colors shadow-lg shadow-blue-900/50">
                  Choose File
                  <input type="file" className="hidden" accept="image/*" onChange={handleUpload} />
                </label>
              </div>
            </div>
          ) : (
            <div className="relative w-full h-full flex items-center justify-center">
              <div className="relative shadow-2xl shadow-black">
                <canvas 
                  ref={canvasRef}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                  className={`max-w-full max-h-[80vh] object-contain bg-gray-800 ${activeTool === EditorTool.DRAW ? 'cursor-crosshair' : 'cursor-default'}`}
                />
                
                {status === 'processing' && (
                  <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center flex-col z-20">
                    <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
                    <p className="text-blue-200 animate-pulse">Magic in progress...</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Panel */}
        {image && (
          <div className="h-auto min-h-[5rem] bg-gray-950 border-t border-gray-800 p-4 z-20">
            {activeTool === EditorTool.MAGIC_REMOVE || activeTool === EditorTool.MAGIC_ADD || activeTool === EditorTool.ENHANCE ? (
               <div className="flex items-center justify-center gap-4 max-w-4xl mx-auto">
                 <div className="flex-1 relative">
                   <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                     <Icons.Magic className="text-purple-500" size={18} />
                   </div>
                   <input 
                     type="text" 
                     value={prompt}
                     onChange={(e) => setPrompt(e.target.value)}
                     placeholder={
                       activeTool === EditorTool.MAGIC_REMOVE ? "What do you want to remove? (e.g., 'the red car')" :
                       activeTool === EditorTool.MAGIC_ADD ? "What do you want to add? (e.g., 'a sunglasses on the cat')" :
                       "Enhancement instructions (optional)"
                     }
                     className="w-full bg-gray-900 border border-gray-700 rounded-xl py-3 pl-10 pr-4 text-white focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
                   />
                 </div>
                 <button 
                   onClick={handleMagicAction}
                   disabled={status === 'processing' || (!prompt && activeTool !== EditorTool.ENHANCE)}
                   className="bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-3 rounded-xl font-medium flex items-center gap-2 transition-colors"
                 >
                   <Icons.Magic size={18} />
                   Generate
                 </button>
                 <button onClick={() => setActiveTool(EditorTool.NONE)} className="p-3 text-gray-400 hover:text-white">
                   <Icons.Close size={24} />
                 </button>
               </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-4">
                <span className="text-gray-500 text-sm font-medium uppercase tracking-wider mr-2">Download:</span>
                
                <button onClick={() => initiateDownload(Resolution.RES_480P)} className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm border border-transparent hover:border-gray-600">
                  480p <span className="text-green-500 text-xs ml-1">Free</span>
                </button>
                <button onClick={() => initiateDownload(Resolution.RES_540P)} className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm border border-transparent hover:border-gray-600">
                  540p <span className="text-green-500 text-xs ml-1">Free</span>
                </button>
                <button onClick={() => initiateDownload(Resolution.RES_720P)} className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm border border-transparent hover:border-gray-600 relative group">
                  720p <span className="text-yellow-500 text-xs ml-1">$1</span>
                </button>
                <button onClick={() => initiateDownload(Resolution.RES_1080P)} className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm border border-transparent hover:border-gray-600">
                  1080p <span className="text-yellow-500 text-xs ml-1">$2</span>
                </button>
                <div className="relative group/4k">
                   <button onClick={() => initiateDownload(Resolution.RES_4K)} className="px-4 py-2 rounded-lg bg-gradient-to-r from-yellow-600 to-yellow-500 hover:from-yellow-500 hover:to-yellow-400 text-white font-bold text-sm shadow-lg shadow-yellow-900/30">
                    4K Ultra <span className="bg-black/20 px-1 rounded ml-1 text-xs">{userState?.isPremium ? 'Pro' : userState?.hasUsedFreeTrial ? '$5' : '1 Free'}</span>
                  </button>
                  {/* Tooltip for 4k Status */}
                  {!userState?.isPremium && !userState?.hasUsedFreeTrial && (
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-32 bg-blue-600 text-white text-[10px] text-center p-1 rounded">
                      1 Free Trial Available
                    </div>
                  )}
                </div>
              </div>
            )}
            
            {errorMessage && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-4 bg-red-500/90 text-white px-4 py-2 rounded-lg text-sm shadow-lg backdrop-blur-sm animate-bounce">
                {errorMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default App;