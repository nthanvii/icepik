import fcntl,socket,struct
s=socket.socket(); r=struct.pack('16sh',b'lo',0); f=struct.unpack('16sh',fcntl.ioctl(s,0x8913,r+b'\0'*22)[:18])[1]
fcntl.ioctl(s,0x8914,struct.pack('16sh',b'lo',f|1)+b'\0'*22)
