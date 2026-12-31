// XPBD cloth: stretch, isometric bending, capsule colliders with friction, vertex self-collision.
#include <math.h>
#include <stdlib.h>
#include <string.h>
typedef float f;
static int cmpn=0;
void sim(int n,f*x,const f*w,int ne,const int*e,const f*el,const f*ec,int nb,const int*b,const f*bw,f bc,
 int nc,const f*cap0,const f*cap1,f*cap,int g0,int m0,int m1,f fric,f thick,const f*restd2,f selfd,int nt,const int*t,const int*tp,const f*press,const f*acc,int accf,int frames,int sub,f damp,f grav){
 f*v=calloc(n*3,4),*p=malloc(n*12),*nr=malloc(n*12);
 int hs=1;while(hs<n*2)hs*=2;int*head=malloc(hs*4),*next=malloc(n*4),*cell=malloc(n*12);
 f h=1.f/60/sub,ih2=1/(h*h);
 for(int fr=0;fr<frames;fr++){f pr=press[fr];
  {f gr=g0>0?(fr+1.f)/g0:1;if(gr>1)gr=1;f mt=m1>m0?(f)(fr-m0)/(m1-m0):0;mt=mt<0?0:mt>1?1:mt;mt=mt*mt*(3-2*mt);
   for(int i=0;i<nc*9;i++)cap[i]=cap0[i]*(1-mt)+cap1[i]*mt; for(int i=0;i<nc;i++){cap[9*i+6]*=gr;cap[9*i+7]*=gr;}}
  for(int s=0;s<sub;s++){
   if(s==0){memset(nr,0,n*12);for(int i=0;i<nt;i++){const int*q=t+3*i;f*A=x+3*q[0],*B=x+3*q[1],*C=x+3*q[2];
     f u[3]={B[0]-A[0],B[1]-A[1],B[2]-A[2]},g[3]={C[0]-A[0],C[1]-A[1],C[2]-A[2]};
     f c[3]={u[1]*g[2]-u[2]*g[1],u[2]*g[0]-u[0]*g[2],u[0]*g[1]-u[1]*g[0]};
     if(tp[i]>1)continue; for(int k=0;k<3;k++)for(int j=0;j<3;j++)nr[3*q[k]+j]+=c[j];}}
   f dk=1-damp*h;
   for(int i=0;i<n;i++){f a[3]={0,0,g0>0&&fr<g0+8?0:-grav};if(fr<accf)for(int k=0;k<3;k++)a[k]+=acc[3*i+k];f l=sqrtf(nr[3*i]*nr[3*i]+nr[3*i+1]*nr[3*i+1]+nr[3*i+2]*nr[3*i+2])+1e-12f;
     for(int k=0;k<3;k++){f*V=v+3*i+k;*V=(*V+h*(a[k]+pr*nr[3*i+k]/l))*dk;p[3*i+k]=x[3*i+k]+h**V*(w[i]>0);}}
   for(int it=0;it<2;it++)for(int q=0;q<ne;q++){int i=((s+it)&1)?ne-1-q:q;int a=e[2*i],c=e[2*i+1];f*A=p+3*a,*B=p+3*c;f d[3]={A[0]-B[0],A[1]-B[1],A[2]-B[2]};
     f L=sqrtf(d[0]*d[0]+d[1]*d[1]+d[2]*d[2])+1e-9f,C=L-el[i];f al=(C<0?ec[i]*6:ec[i])*ih2;f lam=-C/(w[a]+w[c]+al);
     for(int k=0;k<3;k++){f g=d[k]/L*lam;A[k]+=w[a]*g;B[k]-=w[c]*g;}}
   for(int i=0;i<nb;i++){const int*q=b+4*i;const f*W=bw+5*i;f den=W[4]*ih2*bc;for(int j=0;j<4;j++)den+=w[q[j]]*W[j]*W[j];
     for(int k=0;k<3;k++){f K=0;for(int j=0;j<4;j++)K+=W[j]*p[3*q[j]+k];f lam=-K/den;for(int j=0;j<4;j++)p[3*q[j]+k]+=w[q[j]]*W[j]*lam;}}
   // self collision
   if(selfd>0&&(s&1)){f is=1/selfd;memset(head,255,hs*4);
    for(int i=0;i<n;i++){int*c=cell+3*i;for(int k=0;k<3;k++)c[k]=(int)floorf(p[3*i+k]*is);
      unsigned H=(c[0]*73856093u)^(c[1]*19349663u)^(c[2]*83492791u);H&=hs-1;next[i]=head[H];head[H]=i;}
    for(int i=0;i<n;i++){int*c=cell+3*i;for(int a=-1;a<2;a++)for(int bb=-1;bb<2;bb++)for(int d=-1;d<2;d++){
      unsigned H=((c[0]+a)*73856093u)^((c[1]+bb)*19349663u)^((c[2]+d)*83492791u);
      for(int j=head[H&(hs-1)];j>=0;j=next[j]){if(j<=i)continue;f*A=p+3*i,*B=p+3*j;f D[3]={A[0]-B[0],A[1]-B[1],A[2]-B[2]};
       f l2=D[0]*D[0]+D[1]*D[1]+D[2]*D[2];if(l2>=selfd*selfd||l2<1e-14f)continue;
       const f*Ra=restd2+4*i,*Rb=restd2+4*j;f r2=0;for(int k=0;k<4;k++)r2+=(Ra[k]-Rb[k])*(Ra[k]-Rb[k]);
       if(r2<selfd*selfd*2.2f)continue;
       f l=sqrtf(l2),W=w[i]+w[j];if(W<=0)continue;f g=(selfd-l)/l/W*.8f;for(int k=0;k<3;k++){A[k]+=D[k]*g*w[i];B[k]-=D[k]*g*w[j];}
       // friction between layers
       for(int k=0;k<3;k++){f rv=(A[k]-x[3*i+k])-(B[k]-x[3*j+k]);rv*=.25f/W;A[k]-=rv*w[i];B[k]+=rv*w[j];}
      }}}}
   // capsules: a.xyz b.xyz ra rb ysq
   for(int i=0;i<n;i++){if(w[i]<=0)continue;f*P=p+3*i;f best=1e9;f bn[3]={0,0,0};
    for(int c=0;c<nc;c++){const f*C=cap+9*c;f ys=C[8];f q[3]={P[0]-C[0],(P[1]-C[1])*ys,P[2]-C[2]},d[3]={C[3]-C[0],(C[4]-C[1])*ys,C[5]-C[2]};
     f dd=d[0]*d[0]+d[1]*d[1]+d[2]*d[2]+1e-12f,tt=(q[0]*d[0]+q[1]*d[1]+q[2]*d[2])/dd;tt=tt<0?0:tt>1?1:tt;
     f r=C[6]+(C[7]-C[6])*tt+thick;f g[3]={q[0]-tt*d[0],q[1]-tt*d[1],q[2]-tt*d[2]};f l=sqrtf(g[0]*g[0]+g[1]*g[1]+g[2]*g[2])+1e-9f;
     if(l-r<best){best=l-r;f m=(r-l)/l;bn[0]=g[0]*m;bn[1]=g[1]*m/ys;bn[2]=g[2]*m;}}
    if(best<0){f dep=sqrtf(bn[0]*bn[0]+bn[1]*bn[1]+bn[2]*bn[2])+1e-9f;f nn[3]={bn[0]/dep,bn[1]/dep,bn[2]/dep};
     for(int k=0;k<3;k++)P[k]+=bn[k];
     f mv[3]={P[0]-x[3*i],P[1]-x[3*i+1],P[2]-x[3*i+2]};f dn=mv[0]*nn[0]+mv[1]*nn[1]+mv[2]*nn[2];
     f tg[3]={mv[0]-dn*nn[0],mv[1]-dn*nn[1],mv[2]-dn*nn[2]};f tl=sqrtf(tg[0]*tg[0]+tg[1]*tg[1]+tg[2]*tg[2])+1e-12f;
     f lim=fric*(dep+2e-6f);f k_=tl<lim?1:lim/tl;for(int k=0;k<3;k++)P[k]-=tg[k]*k_;}}
   for(int i=0;i<n*3;i++){f vv=(p[i]-x[i])/h;v[i]=vv>4?4:vv<-4?-4:vv;x[i]=p[i];}
  }}
 free(v);free(p);free(nr);free(head);free(next);free(cell);}
