// App.jsx
import React, { useEffect, useState, useCallback, useRef } from "react";
import { GroupInteraction } from "./components/GroupInteraction";
import { useSocket } from "./hooks/useSocket";
import { useStore } from "./store/useStore";
import { LoginModal } from "./components/LoginModal";
import { ContextMenu } from "./components/ContextMenu";
import { LoginPage } from "./components/LoginPage";
import { AuthProvider, useAuth } from "./AuthContext";
import styles from "./App.module.css";
import { MessageByPhone }   from "./components/MessageByPhone";
import { MessageByFriends } from "./components/MessageByFriends";
import { MessageByGroup }   from "./components/MessageByGroup";
import { ToastContainer }   from "./components/GroupInteraction";
import GroupSearch from "./components/GroupSearch";
import { ZaloBrowser } from "./components/ZaloBrowser";
const LOGO_SRC = "data:image/png;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAICAgIDASIAAhEBAxEB/8QAHQABAAEEAwEAAAAAAAAAAAAAAAQFBgcIAQIJA//EAFoQAAEEAQEDCAIJDwcLAgcAAAABAgMEBQYHERIIEyEiMTJBURRCFSNSYWJxcoKxFjM1N0NVc3SBkZKUobLRFxgkJSc0NkRTVmNkdZOiwcLSJrM4RVSDo9Ph/8QAGwEBAAIDAQEAAAAAAAAAAAAAAAMEAQIFBgf/xAAuEQEAAgICAgEDAgUEAwAAAAAAAQIDEQQhEjEFE0FRFDIiM2FxgQYVNEIjJLH/2gAMAwEAAhEDEQA/ANMgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABzuOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcqAQbgTsfjMlkJmxUqViw9exscaqYmYj2amfSCpwZCxmyHW9/hcmLSBrv89IjC4avJ91fP3rNCL5T1I55GKvuUn0r/AIYd6TnepmK3yeNfRNc+rHRt8PgydE+ksfVGz7WWm97szgbtePwlWNVYvzhXPjt6lrNLR7haYOz2K1TqStQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHO8ISsdSmu2Wwwt3uX9heGK0vViaj7Xtrvc+BXzcnHh/dKfFx75PSxlRfJR+cyd7GY7s9Ei/MQ7mn8ZMzc2LmV82lWnyeOffSeeBeIY8BW8vp+3R9saznIvdNKLv8AM6FLxeNxKnelqTqXUAGzUAAAAAAAAAAAA7o1z16OlQOhynvnLmq1dzk3FQw2Ju5e22CjXfLIvuW9CGLWiI3JETM9Kem/eXNpXRma1C9Fqwc3D4yv6GmRdEbMaVVW2szwW5k6ea+5p/EytiqEUMDWxQsa1vYjU3Ihy+R8nWvWPuVzFxp/daOliaT2T4Sjwy5Pivz+S9Ef6JlLDYmrSgbFUpxQN8mRohJoVO71Ct1IOHrO4Gt+Ecq+a953aZW60rHooVN3D1Cu0KndKQ/OY+qv+dc31YyO/XXo/wBaxnF8pxpE77ZncdL+oU+71CswUWTMdFLCxzXdVWOZvRTF1TagsXDzuJ6vwZC7tNbVNM2+GG2k2Pd/rWdH6Rn0itSYWbtZ5NmkdX15LuFazBZdzeJOZT2mRffb4fkNLNoWiNQaFz0mKz9R8UjXdSRO5Knm1x6d18jXuQNlqTMla7uua/eWZtX0Tg9faZmxGXrMV6NX0exw+2RP82nQ43Nms6t6Vr4d9w8zVG4ujaNo7KaH1LZwmUj3Ojd7XJ4SM8FQtc7kWi0bhVcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADk+9SCSzM2GNN7nLuPju8C9NFY1WR+nSs731v4iHkZYxUm0psGL6ltKxhsbBjqzWtZ1nfXF8ya3tG5T6PilZ1nRPa3zc08tkyTkt5S7daxWIiIfIeBycGsxpL5O3eTrlu6h05FYTnqTOCbxj8FLhBZwZrYZ3E9IcmGuSNSxTPFJBKscrdzk7UOniZHzmGr5JnVTm7CdjiwslRs4+06Cdqtkb2nf4/Jpmr17cbNgnHKGACygAAAOeg+9WvPZlbFBC+R69iMTepknRGwraVqlY30tPWKtaT/KLftLN3xqa2yVr7lmImfTGBOxeMv5O02rj6k1mZ/QjI2Kqm2Wk+StgcLW9kteah51kbeKSGv7XGnynqUrWW2TZ/s+rSYLZThKM1tE5t15I+onzu15X/U+U6pG/wCrPjqe2LK2x63iMc3L7QcrBpukvS2GTrWZfeawtbNZPDNl9A0fi5Y4uz0ux17Mv/Rn5CVZh1Xr7Luy2cuTzPcvWnm7ETyRpful9J4/FMa+KHnJvGV/aQ5uZTFOpnc/hYx8a1+56hZmk9ntq89trKvdDGvTzX3RfjMu4DC08dVbXpV2xonknaSaNTu9Qr9Cp3Oocnk8nJl6npepipTUR260and6hXKFTu9Q5oVCrMibEzhK8Qza07iNPnxtrs904ptuxLN33v4fckucgTmZ9iDOQZ+0nTkGftMT6bShvIkhLeRXmjMekzT2pstp622bHWnsb60Ku9rX5pmrRmusfqaDgX+j3Wt9shc79019n8D5VLVjH2226k3DLG7ia5pnyknHEsn8pbQcGtdISWa0TfZWiiywv3dLk9ZpovNG+KV0cjeFzV3KnkehGiNUxajxPX6tqNvDMz/uNRuUlpNNNbQJ7FeLgp3/AG6Pd2I5e807nx2fceMuZyMfjO2KwAdRWAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA5TtAl4ys65cjgb08SmVMLjrFmWvjaUPFLI5GRsanaWZoOoivktO9XoQ2v5MGimyLLq29Dxbnc3WaqfpOPO/L8nxnx31DrcTH403r2uzZPsfxWAoRXs5WbfycjeJWvbvZF8HhMg5PBadmoubexOOdA1vW52BGoiFWNWeWXtQnpq3QeEsOjV6cd+VjulU9wcLhYL83LqPX3ltmy+Eb2t3bRFs3oZVz9Kajqyyce6amyTfwL8FxYjHb+s0xKi+ReWkcw5/DStP+Qq+J6TkfGxjxxNJ3pFg5k2nV1zg4OTleXXp0ZhzXT2xpVJMPQy0PMXIt/kvihTIF67S4cT6hmuSazHj1KPJTy/ctazsoWfrY3Js+KZNxxU2KaisScKWqTW+fGZWxSd1C68V6hej5DPEa2qTx8bEmE5O9+xK32Qz9aJju3mmKq/tMlaS5OGiq0iPydq7k3J6qrzSF+4rtafLVW0rSeiqrpMtkWrY4fa4I13yL802jk8jLOoQ2x0qvfQ2hdGaZY1cRgcfUc311j4pP0ndYpG17bxovZ/VdXbcZlcru6tKq/erV+E7wNV9pO3vWOs3uxWBbLicc9eHghf7Y9PhO8Cw8TpaSw/0jJSuc5V3qm/fv+U4njDXFHlmn/DWsTknVI1CvbRdpuutquRfBYldDQ3+10oF4Ymp7/mdNMaMq1UbPc/pE3uV7qFfxWOgrsbFBG2NE8EQuChU4Srn5trbpSNQtU49afxTO5dcdSazha1nC33iu0andVWHajU+AV6jS7pRiNpbWdaFUuTFYx03W7rfdE/BYF/A2Wx1W+q3zK7I1sUfC3q8JtP8AVFMztTlibXZwtIs5OnIE/abt0CfsIM5On7CDOaz7YQJ+wgz9pPnIE/aYn02lDeRJCW8iSGnoiEWchz9pMnIc/aPt0lSdOZixhMzFbh7vFukb5oVflK4qvqTZ0maqdaSpumjVPcesWrOXfpK4zMaUyOn7fW5yuqRo7ychPxb+GSJV8+Pyq1CBOylV1LJ2aj+h0Mqs3fEpBPVOOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOU7B4hOw+9GN0tmKJva56bhM6hmI3LI2kqT20qkDW9aZyfnU3z0DiUwejsdjms4VjhTi+UaebLMc27rfCVODq89HxJ7yG77GcDGs9VvVPB/J5Jvk3Mu7EeMRD4ZO22jQsXJe7DGsjvmoeZu0XOz6k1plczM9Xus2XuRfg7+g3+2/5T2F2RahtNfwOWs6GNffcecD1VVVy9qqdr/T2OIx2v93P5tu4h1VTtG58b2vau5U6UU6HO/oPRKLIuncszIVkbK/dNH2oVbs+MxZStS052zwu3OQurH6ujVnDcicjvNnYcblfHzNt09Onx+bERqy6oO+0uHE+oWPBqXE9X2xzfjQlO19jqbN1WKWZ36KFOPj8sz6WLcmn5ZZxPqkrMa109pqDfkbzVk4eiBnTIvzTX3Ma/1Bf3xV5fRI18Iu385BoYHI5Obn7TnNa7pV713qpbpwKUjeWf8KtuRfLOqQyDrHbbn8nx0sBF7GQL1eNOmRf4Fj1MBkMpZdcyc8u9/S5z3b5HfnLhx+KpUWtWOFjpPdL2lUpx852d01vzorHjijSXHxO937RcXjYKrGtgia1vivipcFGp3eoMfT3cKqwr9Gp3eoc29rXndpWpiK9Vh0pVe7uYV2jU7vUO9Gr3eoXXprT1vJztZXh6vrPd2Iaa32jtdDxWPfYeyGJnE53qtMi6e03FSY2W31p/c+CFcwWBqYaDhb1peHrPcSJzfxQTbelPnIM5UJyBObt0Ccp85PnIM4bKfOQJyZkp4q7HS2Hsia3tVy7kMT602vYLEvdXxv8AWdlvV6He1p842x4MmWeoRWy1r7X9OfehpzM5P+6UpnN91w7kNXs7tN1Vk7bZ47zqTY13xsh6NxtdyU9r1jW2Pk07nVRctUj4mPRN3PMTw+M25vCy4Mf1IncR7hrj5NLTrSrY/ZTlJeF9y5DXb6yN6VK5BsjwzPruRsS/JaiGRgecnPkn7rrHk+yLTj2Oa2e413nxcRZ2rdj96nXdYwtz03hbxc29u55nQCORePuNMb0Utd7q9hnDLG7hVHJ2H105ddj8zBL6vFwr8RnjbXoOvlsbLm8dDw34G8UjW+uhrpPxN+U06fGyxfv8NZjrpi7bDRShtBycbG8LZJOdb8S9JZydpkTbe3nc3QvJ92qIjl99DHaHssFvLHEuHkjVphwoAJWoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcp2nAA5KppqFZsxC3ydvKWV7RbOLMt95FIs86xzKXBG8kQztsLcxm03F8XulNyjRbQ+S9hdW4zJP7sEyOX4jeKlZht1IrcXWbLGkjXNPBc+vcWdu0eoYd5Zd11fYxah/z1mNP2GhXgb1cteF79kXE37naj4vzGivkeq+DjXG/wAuRyv3uAAdhWc7wd443yO4WtVVK9jdMW7HWm9pb8LtI8mWmON2lJTFa/qFAaiuXc1Ct4nTl2513okMfunl10MJRo8LmRc65fXeVFy7zmZ/ktdY4/yv4uB97Sp2MwlKjwu4OOT3bypHPCfeCu55zL5bXndpX61rSIisOIInOKxRqd3qHejU7vUK7Rqd3qEUV0TLrRq9DeoVyjT7vUPticbLYnbXhh4nO6rWtYZt2f7N2VGRXs71pe8yv4N+UYiu1fJk8Z0tTQ+greR4bdv+j1fhdr/kmU6lGpjqja9SHhib7kq0vCzqM6rW91rSFOSTHWle07QZyBOTpyDOZIhBnKfOTpywdo+0bTOjYXuvW2yWvudZi75FN6Yr5JiKwecV9rgtvazic7qtb2ucYj2h7YtPaf5yljHMyd1vV4GO9rRfhOMM7Rtruo9WyS14ZX4/Gr2V2O6VT31MbeJ1eP8AHRXvJ3KtfkTPVV3a21/qPVUzvZC2sdf1YInbmf8A9LQT3wFOlWsV6iFeZmfYZE5POel0/tbwltrtzZLDYZPfa7oMd+JWNITOg1VjJ07W2mO/5iPkV8sdon8M0nVol6jA+FB6TUK7vdQo79h9z5tPt3gAGGLW06yM4o3Mf1mubwuaam7V8G3B6zu02M4YnO5yP4lNtDX3lN12sz9C23vOh4S1xbzS0dM4/TWna4vFRxrvJz2mOfEyZtSansJA5PVl6DGfie64VvLDEuNyY1klwAC2gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABz4FxaEX+tH/ILd8C4dCrw5V/yCvyo3hsm4/8yF9Iu4zpsU2wV8TRiwGpH8NePor2u3hT3LjBQPJ2xReJiXfnttft3bi9abG8vVxF6taekXpETY3Iqru6VPP9K1hVRqRuX8hleG3Zg4uamli4uq7gkVOIjsZG3usY35KHQ+O5H6XHNfajm4n1JidsfU8BkrK9SBzU83dCFaoaSYm51ybt8GF071O3D7xJf5LLf10kpwsde5Q6ePqU/rELW/C8SUc8JwVLXtbu07WYrWPUABKq13vTicab71pl1qV3uK3Rq93qHalV6W9QrtGl3eoa+O9Iptp1o1O71C7dL6et5aw2Guzq+MjuxCTpfTj7HC6x1YvLxUyvp6vXqQtiiZwtb7k2iEVrxPSp6D0xjsIxqtZzth3a9zf3S+07jSg4v1SvJ3Gm6pM+oQZyBOT5ymX7FetA6WWZkUUbeJz5X7kaKxM9RG2JnSHOW3q7UWF03jnZDN3q9aGNva9d/F8kxNtj5RmGwXO4rSPDlL7eq6wv1pi/9TVTWGrc9qzIuv52/LalVehFd1WfE06GDgWvO7dQivn11DMW1flC3smsmP0gx9Or2Lae3dIvxJ6pga/ds3rT7VuaSed673SPXeqkbecHYpjrSNRCtMzPsABuwAADlCo6fa52cpNb0qthn7xTvEuPZtUdf13hajU3rJdib+dyGmW3jSZ/o2p+6HpjhvsRS+DCz6CUdIGc1A1nuWo05PmOSd2270OwANoAwJyn5W+ymOi9ZrVcZ7NYuUDlG3teyxN6zasaRk/GiZtoYK2o/YOP8KYzTtMlbUXf1LA3/XKY1TtPd/Hf8erkcv8AmS4ABdVgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcqVvRbuHNx++ilEQqOnZOaysL/AHyPNG8cwkwzq8SyR4HIB5HT0O9uDkA3rHUm9hwcgxaNG5AcE+jXd33CsyTGnSpXc7rOK3Rqd3qCpX9d3VaT4LETOrF1ne6Nd+ttLSnY6lxcJduCpRRcLndZxQMd1uFzi6MT2tN6ztDbrS7MV6hduM9UtPEeoXZjPVMz3OkVul14v1Su+owsTO6vwGj8U7IagyNepCib0R7t7nfJaaxbaOVNmM42fFaIjfi6buq62/68/wCL3Jdw8K+SYn1CnfLFemw21vbHo7Z/VdHevNsZHh9rpV3b5F+V7k0w2t7a9Wa9sSwS2PQMWi+104F3IqfCXxMer7J5zJOVUtX7cq71Xpke5TJGjNge0XUiNk9ilxtZ33a2vB0fEdauHFg9oJte/qGJkCm1GL5KEbWN9ldUOR/rNrwfxKnPyXNKp1GZ7JcXnwMMTzsMfdn6N/w1E7RvNoshyXcd2UtTzcX+uhT/AKFm5rk46qqN4sbkMffXy4ub/eN68zFP3Po3/DB+84Lx1Hs31lgd78hg7KRp68beNP2FpPjfG/hezhXyUnretvUo5rMe3zOUOAbMO2/wMuck7Auze2HGSKziipKtmT4m9JiJEN1ORRol2H0pa1Vei5ubILw1uLt5tO1TnfLciMPFtM/fpPx6+V4bFAA8BMbdkABsIGocjFicJavTdVsEauNPc7efk8tavS9Z08ivMx8oXVbZF+pypN0d6w5v7phCfwOnxsMxETLO1h7VZd9Ws33T95jpC+Nq0yuuVYPctVSx0TpPY8KvjhrDi8id5JcAAtIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcofWtJzc7H+TkU+XYPfMTG40zE6nbK9SVsleJzfWTiO7u0pOlrPPYqPr9ZnQpVjyvIp4Xmr0GO26xIADSjaAeAPqx7W+pxONbQ3r6fepV4+s8n+lQVf9a7yaUl9iV/V7rfJp8+w1lpEJs2QsW3ta7qt8mlVxPqFvQd9pceK7GmYiZkn8rpxXa0uvE9rS08bI1jON72Na3tVxSdS7U8PgmPgxn9Y3W9G5n1tF+E4nw8fJknqNQq5MsVlmeK9UoVHWLcrYII04le9dyIYv2j8oeljIpcfo6Ftux3XW39xPk+ZjaDE7S9qdprp+dr45zurx+1wtT5PRvM07NOT9pXDvgu5tXZe2nW4X9EKL8nxL9aYOPH/kncqc2vf1Gmv+O07tM2tZvn0r5HKySO+vyb0jZ+XsQz/s65ItKNkdrWuYdLJ3lqVehv5XGxWnqdSlXbXqVoYII+xjGcKIXJ6jTTJzr2jVOoafRiO7LK0ls+0fpCFsGAwNGorfuqx75V+c4q85UJynzlO17WncztNXr0gzkCcnzkCc1ltVBnKfOVCcp85lLE7QJ2NdxNd1mlmal0NpfNsct/DV1c714o+Bf+UvScgTiMl4ndeiaxPtgHV+war1pdO5F0a+EM/Sn6RizUOz3VWE3ut4uZ0TfusScbPzm4M5Bn65cp8hkpGp7Q249JYI5POxjJ64zcV7K1pauEryIs8r03c58Fvvm9uOpV6FCvRqQsighjbHGxvYiNMFY3N5TD8Lcda5lrfU8P0S5KG0+3FwtvUmS/CidwuOR8hkzcu+59fhPhxRjr17ZYBY1Tahp2X66k1d3k5m8lz7R9KxM4vZDi+C1vScv6N/wm1K7iwtqGvKmnKLqdN/O5GRvCiN9T4Ti19XbWZZmOrYKtzXF1eel73zWmIclZsW53WLEz5ZZHcTnOd3i1h4sxHlMM7+yNkbFi1PLYsPc6WR3E5XeJTbBMnINt7WwOc7utTiOhFdzDNp0xRtHn53UUjfcIiFsp2EzM2PSspZn929VIfgesx18aRDg3ndpl1ABI1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOUAuDRmR9Evc29/DG/6S+t29DE7HK1egvXTOebKxta3Jwvb0Iq+JyufxZv/AB19uhxOR4/wyuMBXcfdBx4/s6m9h2OpxvMTM71EMxrXbk5I09yrWX2+VqfGpRslqmrCqtps43efgTY+HkyeoQZM9Kffa5IujrSP4Wnxuayx+K6sC+lzeTO4WhBFmtQO9sfzcDvyML20rpXG0lbLPH6RN5v7hbthxYdTbuY+0K/1L5uo6hTakGstbzNa53oVF35Gbv8AqZP0Bsx05h3tntw+yFpvW45uxPmk3F8LeFrWcLS7MT6pFl5WS0ajqD6Nax73K68K1rY2taxjWt7GtLtxnqlp4j1C7MZ6pStvbMzC68X6pXk7jSg4v1SvJ3Gm6BBnKfOVCcp84iNiDOQJyfOQJzDaPSDOU+cqE5T5zZvVBnKfOVCcp84SRGkCcgzk6fsIM5rPsQJyDP2k6fsIM/aYn02lDeRJCW8iSEZEos5Dn7SXP2kSftNkqJOW1ra82jp6d3H7ZInAhc1gxZtWybZLseNi7sXTJ8oucHDN8sT+Fbk5PCn91jHUA9I5AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcp2nAAq9DPZCn0RycbfJ/SVNmr5fWqR/kLW6fMENsGO/uEtc949SuefWFt6b2V2NXzKda1Bk7XQ6fg+R0FJ/OOjzM1wY6+oJzZJ9y7ySPkXe97nKnmSKVttZ3Etdki/DIiHJJMQjiZhXPqoyXquij+Jh2Zq7Nt7ttWlA3g1jFT8N/q3/K6I9eamj7mQe0nVNqOs6q9TItd8piKWSoEYqfhr52/LKuO26a3qdslOX5Ue4ujFcpvUtRd0+Dx86eaPc1TAXSOk0njYp+zP1L/ltrp7la0ontblNKyoxe86GREMsaP5SuzLUPDFPk34id3V4LkfC3f8pDzy3DpI7cPFaNaZjLaHq5UyOPydRtvHXa1qCTsex6Kh8p0PNHRevNV6PstsYDMWaqtX62j97F+Npshsy5Uda2keP1xV9FkXq+m1+4vym+Bz83AvXus7S48sf9myE5AnO2Ky2MzeNTI4m5FarTN3o9i70Os5zpiYnUrFZ36QZynzlQnKfOE0RpBnKfOVCcp84boE/YQZydP2EGc1n2wgT9hBn7SdP2EGftMT6bShvIkhLeRJCNhEn7SJP2kyciTu4Fc5xvETM6j7pJnXajaiyEWOxc12Tq8CdX31ME5G1JbuyWpe+93EXZtL1B7J3/QKr+KtCvb5uLKPQ8HjRhpufcuVycsXtqHAALysAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAvLZ5tE1Roa62bCX3pDv69d68Ub/jabV7K9uenNYsio5F7MTl16vNyO9qevvONI0O7XuY9HNXcqdhXzcWmTvXaSmSaz09J38PfTrNIE5qPsu266g0wsdDM8eVxjehEc72xifBcbI6Q13pjV9Xn8TkWyO3dMMq7pE+acXPw8mKd+4XMeaJVmcgTk+cgzlZZU+fsIM5OnIE5qIM/YQZ+0nTkGftMT6bShvIkhLeU7I2qtOq6e1K2KNO10imIpNp1EM+o9vlP4GMtpermV0kxGNl4pF6JZW+HwSNrvaG6xxUMGrmxdizeK/EY2V7nv4nLvcvip2uHwPCfK/tQz8qZ6r6dVcq9p1AOqpAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAS8dduY6021Snlrzs6WvYu5UIgAzJorbzqTFcMGcibloG9HG7olT5xlnBbYdF5djePIegTO9Sdu7/mNQ946Srl4WPJ9tJa5r1+7d+HOYi71qmVqz8XuJEU6zyxOTqvb+kaTwzzxfW5Hs+JdxKZmMnH3Mhbb/APeUqT8bH2lNHKmPcNvrU8UXG50zGt83KWzm9Xacx/E61k4Ed5Mk3r+w1klyeRl+u3rDvjkUiK7eu9TavxlI9yzbmT9oZm1Htbpt4o8RUWd3+dm6DGGodQ5XOzc5fsOc3wYnQ1PyFHG4u4uPjxfthXvltf24ABMjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA5QDgHKhAOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA5Q4AHPxGynJT2V6Q11pvI3dRVHzywzoyNWyK3o3GthuZyDl/8ARmXX/aEOb8ve9OPNqTqU/HrFr6leH82/Zb97J/1l585uTZsulZwpjbTfhNsuRfoPtyqNY57RWhquRwFr0ew+yrHORN/Qay0uUltRrv4nZStOnlLXRTi8Xjc3k4/OMkx/lavfFSdTDN+qeSnpK1E72Byd2hM3upKvOIvyt5q7tQ2eag2fZr2OzcG5jumGZO5KnmhuXydNs8W0itPQyVdlbL1m8T0j7Hp5ofblU6Ug1FspyE7oWOtY5PSYn7ulE9Yl4nO5ODP9HkTtpkw1vTyq032F6exuqdpeKw2WjfLUsSbntau5VNt81ydNmVfE2p2Yq018UD5G+3O7UQ1d5L/Rtmwf4R37pv8A6i+wGQ/Fn/QZ+X5WXHyK0pMxEscfHE0mZeXeVibBkrEDe6yRUT85DJ+d+zF38O/6SCnaelr6U/u3P2ObCdnuotnGFzOTx08lu1Cj5VbO5qKphPlUaIwOhtb1sdgIHw15aySKjpOLpNvOTt9pzAfijfpNauXUzdtGxrvOin7x5v4/lZb861LTuO13NjiMW4hg7S+Aymp81BiMRWfat2HcLGt+lTa7QHJUwFalHZ1hfnuWXN4lhrO4I2fO8T5chrSUEeBvawsQ8Viab0eurk7GJ3uEyxt42lV9nGkHZFsXP5GyvNVIvBXebhzufnycn9Pg60YcVK08rRtFg2EbLoo+H6mKzuH1nrvUouo+TTs3ykbkqVJsZMqdDoJFVqfNNXMxt72o5K86dNTWqjXfcarlZGn5EMk7CuUVqZ+qaeF1faiu0bT0iWzLua+JV8XO8jGTg87HTyrk3MM1y4rzqY0sDbbsRz+zl3p8cnshhnu3NstTcrflJ4GI/E9L9Y5LReodLZHDXc9gpIbVdWKi3Iu3d0esebuYqpTy1qsx6SNimexFTpRURTp/F8zJyKTGSNTCvnxxSekEz3yStnWmdfZLMw6lqvnbWgY6LhkVu7eu4wKbScgfpy+ovwDP3iT5PLbFxrWpOpOPETeIllf+bdst+9U/6046v5Nmy57Eb7F2mb/WbZd/AuPlC6hy2l9luSzWEtOr24lakciJv3dJqJU5SG1OB/2ZhlT/AFkCKcLicfmcrH9SuSY/ytZr4qTqas86h5KmhrVV3sPcv0JvByyc439prTti2U6h2b5FrMhH6Rj5V3QXI+ljveXyU2e5Oe3eXXmSdpzUNeGvleb44ZWdDZd3e6PMyNtt0xV1ds0y2Onh4npXWau7ykanE03w83kcPP8AS5E7iWtsWPJTyr089tA4+tldY4rHXWq6vYssjkRF3b0VTdp/Jv2XpBx+xc2/h/8AqXmmWzCNYtpeFif6t6Nq/nPS37h80m+Z5WXHlpGO2omGOLji1ZmYeamVwtCDapPgomr6E3JejNT4PFuNya/Jx2XPgjc/FWOJ0aO/vTzUbPNX+XW1/vpf3z0Yqf3OP8G36DX5fPlp9PwtMbg41Yne4Yk/m37LfvTP+tO/gP5t2y771z/rLjBW1nbjtFwW0LNYjGZxYqcFhzImJCibkLU/nE7VFX7P/wD4k/gYrwedkiLRk6n+pbJiidabA7RdgWznEaIzOUpY2aOzVrSSxLz7uhWoay7ANNYvVu03HYXMxukpzuVHoi7idmduu0nL4uxjL2cV9WwxWTN5pOlFJfJO3fy0Yj5TvoOhTFm43Gv9S2517Q+VL5I1DaH+bdsx+9dj9Zd/A1x5TmySvs/ysGQwcMqYa0m5OJ3Fzb/Leb2yOZHHxu6rW9ZznFs7TNK0Nc6Kt4ay1jknh4oZfJfVeef4PyWamWJvaZrK7mwVmOo7eZSL0m6myjYPs8zuzzC5bJ46Z9u1WR8qtnc3epqFqzBXdN6it4a+zhnqyrG7f4++eh2wr7UenPxNn0nZ+Z5V8WOtsc62q8WkTMxMNMeU9o7B6K2gtxWAgfDVWukm5zt671MT7zPHLa+2y38UaYHVNynV4dpvgrNp7mEGWIi8xDgAFhGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADnwNzeQf/gzL/jCGmXgbm8g/wDwZl/xhDk/N/8AEla4n8xUeXH9rGv+ON+g0iN3eXEn9mNfx/pbfoNJEY9zkRGqqr2GPhJiOLBy4/j6Zo5G000O2Gs2PuyQva/4jdHaa1jtn+ea/rM9Bm/dNceRhs6y9TMT6wytOWtXSJY6iPbuV6r48Jnbbzl4sJspz9xz2tctZYY9/iqnI+RvXLzorWdzGvSxhia4p20t5My/224j8M4391F9gMh+LP8AoPOjYnlW4janhL8vQ1LSI5V8N69p6PXImXKEsXqzwub+kht85Wa8ikz66acXukvLfO/Zm7+Hf9JCLt2paZyWlda5HHX6z43pYesS8PQ9m/ochQMPjbuWvw0aFd89iZ6MjYxN6qp6iuSvhE76UvGfLWnofydvtPYBP9lb9JrZy7Pth4v8RT6TazZfhZtO6CwuHm6ssFZiSN99VNOuWhl4sltdkrRP4ko12QqqeaHl/ia+XNtePXa/yLaxxDZHklxNZsUxCt9Z0rnfpmIuXvYlXKafr8ftXMyP3e/xGQORVnIsjsrXFq/2+lYe1U953dPhyzNC39TaVpZrFVnzzYtVWZkab1WN3YY41oxfI2i3XbE94I00gVR49B3exzFVrmqjk7S9tkWgslr7VtXD14p21XyJ6VYjb0RM8VXwPVXyVpWbWnpRrWbTqFkpJJ4OU69KG4s/JJ0zFXfK/VOT3Marl6kf8DUjOVYqeXt1YJecihmfEx69qoi7t5Dx+Xi5ET9Od6ZyY5pPaCbScgX7Lai/F2fvGrTe02k5A32Y1F+Lx/SV/lf+LZJxo3khmLlZfaPzfxx/vHnzuPQXlZfaOzie/H++efe53kv5it8F1xv8pOXvzZD5O1mWvti046LtW2xq/FvPRDJsZ7GW+PuujX6DTPkibN8zkNc19U36MsGMoLzjJHx7ucf6qNNvtbZOLEaSymRsPY1sNWR+93xHL+YyVy8utadzGt6T8as1xzMvPDQ6f2yUGon/AM3T/wBw9JPuHzTzV2dS+kbU8TOv3XJNf+eQ9KvuHzTb53+dj/sxxf2y84899vW3/vpf/cPRul/c4vwafQecuf8At62/98r++ejVL+5xfg0+gx85G4x6nXTPF63KzMrsn2e5bIT5DI6Uo2LczucmlexUVVIf8imy7/Q7F/oqaqbYtqe0LE7S85j8ZqzK1qkVtyRRRyqjUQs/+WPaf/ppmP8AjqWcHxvI8YmMnWvy0tmpuenz26YnHYTafmMZiqra1SCZWxxM7ELg5Jn258Tu83fQYzzeUyGZycuRytqa1bldxSSyLvVTJnJM+3RiflO+g7HJiY41omd9KuKd5Ib26w4vqUyjm95tR/0GJOSttJbqnCTadyM3Hksc9UYrl6Xxb+hDLmr/APCeU/FH/QedGz/WF3RO0CLO1Fc1IrKpMz3bOLrNPM/G8SORx79dx6X8+XwvENkOWZs2bepM1ti4fb4U4bbWp2s92Zj2FJ/ZFptN/wDkTPpKzir2G1vo6O1Hw2qOQr9Zvb0qndJmlcPX0/gKuIqfWKycEfxFPk82bYa4bx3EpKUiLTav3aWctv7bLPxRpgfwM8ctlP7W2/ijTA57Tgz/AOvT+zmZv3y4ABaRAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA58Dc7kH9OjMuv+0IaYk6llMjRRzKd2xWa7tSN6t+gqc7i/qsM45nW2+PJOOdw9RMrjqOUg9HyNKtaia7i4Ht4kIEGk9L15OKLBY6J3m2sh5o/VFnvvze/47/4j6os74Zm/wDrDv4nFr/p+axqMkrU8uJ+z0vz+p9NaaqOly2Zo0Y429j5ER3zWmm/Kd2zxa5stwGnnOTC1pFVZOznV/gYPtX7ltd9u1LMvw3qpDTpXsOhwviMfFnymdyhycibxqOofSCV0UzZWO3Oau9F8lN2uTvt1weewVXAanvxUctXjSJssy7mWE993maQnZjlb0oW+Zw6cqnjdpjyTjncPULMaf07qWBq5bG0cjG5vVc+NH/tPhgNE6U0/Lz2HwNCi7/OxRojjzjxWtNVYnoxmfyNVPgTqSMntA1nk04L2pspO3yfZVTif7BfevqTr8LM8uNbiO2822LbJpfQOHnjjv17+Yc1Ww1IZEVWL8LyNA9S5i5nc3by99/HZtSrLI731IU0sk0iySvdI53aqrvU+KnY4PAx8Suq9yr5Ms5J7ZL2CbTrWzfVaXFYs+Os9S3D5t80983u0ZrfS2sMc21hcxVtpI3rQrInOJ8FzTzHJVK9dpycVS1LC7zY9UIOf8VTlT5ROp/LbFnmkan09KMrs60NkrXpd3TGMmnXrcawtKtjcXgtP1OGjTo42Bres5jUYh5y1NpWvKkXNV9V5WNm7h4UsL2FNyurtTZVf6yzl6z8uZTnx8Fe06tkmYT/AKuI9Q2/5Re3XBYTT1zT2mL0V7LWo1idLCu+OFq97c7zNJnuV7lc5d6r2qcPc5y9K7zr4Hb4vFpxqRWqpkvOSdyG0vIHXfltQ/gGfvGrSE2lkLtFznUrctff281IqbxzOP8AqcU4962Y7+E7epF+jWyFR1O9WhtQO7zJG70UpjNI6XifxswGOa78WQ80fqhzv34yH6y7+J3TUed+/F7/AI7jix8D4+ryt/q4+8PTHJZfAafqcWQydGhBG3uvkRn7DVLlP7daWocdJo/SEvOY97t9u32LKvknvGuN3J5C502btib5ciqQ+kucP4jHxreUzuUWXkzkjXpdWyb7Y2B3L/l8X0npfu9q+aeVUcr4ntfG/hcnSip2oVH6oc59+b3/AB3G3P8AjY5l4tvWmuLPOOJjXtdWoN38udrz9mV/fPRqj/c4vwafQeVb5pVn59Xu5zfv4vHeVD6os5u+zF7/AI7jHO+L/VRWPLWobYuR4b69vS63pTTtud1ixgqMssjuJz5IEcrj5fUfpT/RzF/qzDzU+qLO/fnIfrDv4hNRZ378ZD9Yd/Epx8DMR/MlL+rj8PQTa3pXTVbZxn5ocHjo5WUZHNe2BGuTqmonJOX+2nEfKd9BjabO5maJ0UuWuOjd3kdM5UUh1rU9Wds9eV8Ujex7F3KdDB8fOPBbFNt7+6C2aJvFoj09QdX/AOE8p+KP+g8v8gv9Ps/hHfSTH5/OPY5jstd4V7W887+JSk37zb4/g/o4mN721y5ZyTuW0fIv2kpUyC6Jylj2md3HTc9ehHeRt3u948p688teZssEqxyJ2ORdyoVD6o894ZnIfrLv4lXmfDY+Rk+pvUpcfJmldMxctro2tM/FGfQYIVekkXblm5NztqeSZ3m9d6kZTq4Mf0scU/CvafKZlwACVqAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOUOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJmNrOt3oKjXcKzSIzf5b13F5bT9n0uiIaMsmTivJb37uGPg3bvyqWtpbo1JjvxqP95DM3Kj/ALjgfkv/AO0p5s16Z6Uj1PtPTHE47Wn3DAhynSpwct7yFxAzFj9iF+/pqPL1cxE501fno4PR13r1d+7i3mJblaWrZkrzsVr2LwuRfBTa2PUMemdmuAyU7OOtuhimTyRW94x3yg9IQyws1lhWMfVmRFtc32dPdf8AlORxObltkmuX19pXs2ClaRNfa1NP7Np8xoGzqpuWijbAx7+Y5ne5eHt628x2nYbFbN//AIfMp+AsfQ410XtLnGzTlteJ+06Q5scUiJ/MHiXtsw0OmtbVqq3LRUp4Go9rHQ8XOJ73ShZKdpduynPrpzWtC69/DA9/NT/IXoUmz+cY5mnuEWPU2iJ9KNqXE2cFnLWJs/Xa0qsVd27fu8Sfs/0va1bqKPD1pWQ8TVe+Vyb0Y1O1TI3KbwDYcpS1HA32u3Hzcq/DTs/Z9BV+Tlia+J01lNX304WK17Y1XwjZ0u/b+6VbcyZ48ZI9z/8AU0YIjJNZ9QxPtE0tHpHP+xK5Ft+RrEdIrY+DgVfDtUtZSr6qy0ud1BdykvfsSq/4kKSXce/GPL2gtrfTtEzjlazzUzdDsAtyxNf9UtfrJxf3V/8AEwrVT+lRonbxobPbasFn85pnFV9PQyyzxyKsiRSI3o4flFHm8i2K9KxbW1nj44mszMb0s3+b7bVP8Sw/qq/+ZjDaDpuXSmp58NLYbYWJGrxpHwb96b+wruR0PtGx1GS7cr3o68TFe962U3IifOLEsTy2H8c8j5Hebl3qT8fymd+UWhFmmJ/66fFTsxrnO3IdfEq+lJK0OpcdJcTfXZZYsm/yRxYtOomUUdzpkLSmxPUOWpRXb1qvjmzN3xslRXSbvhN8CrWuT/kmwcVfUFSeTwYsCs3/ADlUvLbVhdWahpUPqWnc+o1qrJFDNw8fc4Xe+Y1wWldqun8vBkq+MtyuhXic1bLVa9PJ3WOTi5GXJHl5xE/h0LYqV6iu/wCqwNUafyWm8vJi8pFzc7PyoqeaFHQvXatqXMaizzJM5i4sdcrx80sbGub0fEqqWUp1cczaseXtQtEROkmpAs9pkHF33Im8zTFyf7b2Nf8AVJXRHN4v7q7+Jg5O0uXRmSyLtUYxnpthU9JYm7nF90hFyIyeMzS2tJMM03EWjbJq8ny1v/xLD+qr/wCRYG03REmh8hXqyZGK66aPj3tj4d37VMj8p+3Zq2ML6PPLHvjfv4HbvcGC7NmxYdxWJXyu83LvK3DnPesXvbcfhvyPCtvGI0jgA6CsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAqull/wDUuN9+zH++hmTlS/3LAfJk/wC0wnjLK0sjXtcHFzErZN3Zv3LvL32r7QYtbwY+KPFLRSpx9PP85v3/ADUKmbFa2et/tCel4jHaJY7OW95Dg5RelC2gbF7TftCYr5EH0FP2Darr5TFT6JzvtrXsVtfj9dnrRFoao2lwZrZ/W0s3EOgdCjG8/wA/vRd3wdxj7H27OPvQ3KsvNzxOR7Hp4KczFw7Thmt+p3uFq2fV4mPUNpH6d+pjZTncU1/OxxxWHxO+AvErTVFe8pmvLbb/AGT0pZxFjALz9issEkyWejeqd7h4TCi71U2+M4+XDS31Z3Mzs5WSt5jxdQAdFVbLYeP+UrYoyhxNdka6Ixqu8JGd39JPpI+2W1Ho3ZTj9LUn8MtlqQu4fcJ0vX5zjGmyXaFJoh9tjqK3q9ncvNc9wIj07Hd1SDtS1jLrTPNyHo7q0ETEjihdJx7vPpOTThXrn1P7IncLts8fS/qsoAHWUn3prusxqnukNoNs2ps1pfTeKtYKVkU0siskcsaP6OD3zVyNyska73KmeI9vdHmY4ZdJrLwt4etcT/8AWc/mYLZL0vFd6WuPeIiYtOljZTajrvJY2fH3LrX17EaxyN9FYnEi/kMfuarHbnIZ4/l6xf8Aoan62n/gYr2haig1TqWbL16PoTZUYnM85xom5N3buQm483jqaeMI8sV1uLbWz4E7DU1yGUrUUkSPn5Wx8a9ib1IKdh9IpHRvR7F3ORd6KWZ3rpCzLqJdouzKjUgp5+a3QkavC7mOJkO71enfuIumNqW0W9malbn0ttfMxHQtpM7N/vNJGm9umRqY6KjmsNDk0hbwtl5zm3L8rqqVGxt6qNY70HSbI5PDisIqf8rUOZNMsxMWpEz+V6L09xadfh15U9atG7DWeFrbcjXpJ5qnVMFKvYXFrnVmW1dlfT8pJ0om6ONvdYnvFtl3jYpxY4rPtVzWi15mHJWtEqiasxX41H+8hRvHeT8Fd9jsxVv8HOJBK2Tg7N+7pJbxM1mPzDWk6tDMnKt+v4T8G/8A6GC+1TIG1jX8WuH0eaxb6KVWq3pn5zfv+ahYCdpDxMc48UVn3DfNeLX3DqACwiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAdwAatQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//Z";

/* ─────────────────────────────────────────────
   NAV STRUCTURE
   ───────────────────────────────────────────── */
const NAV = [
  {
    id: "account",
    icon: "👤",
    label: "Quản lý tài khoản",
    iconClass: "iconAccount",
    subs: [{ id: "account-list", label: "Danh sách tài khoản" }],
  },
  {
    id: "group",
    icon: "👥",
    label: "Chức năng nhóm",
    iconClass: "iconGroup",
    subs: [
      { id: "group-interact", label: "Tương tác nhóm" },
    ],
  },
  {
    id: "message",
    icon: "💬",
    label: "Chức năng nhắn tin",
    iconClass: "iconMessage",
    subs: [
      { id: "msg-phone",   label: "Theo số điện thoại" },
      { id: "msg-friends", label: "Theo bạn bè" },
      { id: "msg-group",   label: "Theo nhóm" },
    ],
  },
  {
    id: "friend",
    icon: "🔗",
    label: "Chức năng kết bạn",
    iconClass: "iconFriend",
    subs: [
      { id: "friend-add",    label: "Kết bạn" },
      { id: "friend-manage", label: "Quản lý kết bạn" },
    ],
  },
  {
    id: "util",
    icon: "🧩",
    label: "Tiện ích",
    iconClass: "iconUtil",
    subs: [
      { id: "friend-add",        label: "Chuyển UID Sang SDT" },
      { id: "util-search-group", label: "Tìm Kiếm Nhóm Zalo" },
      { id: "zalo-browser",      label: "Trình Duyệt Zalo" }, 
    ],
  },
];

/* ─────────────────────────────────────────────
   ACCOUNT DROPDOWN
   ───────────────────────────────────────────── */
function AccountDropdown({ socket, onAccountAdded }) {
  const { user }            = useAuth();
  const accounts            = useStore((s) => s.accounts);
  const selectedAccountIds  = useStore((s) => s.selectedAccountIds);
  const toggleSelectAccount = useStore((s) => s.toggleSelectAccount);
  const fetchAccounts       = useStore((s) => s.fetchAccounts);
  const removeAccount       = useStore((s) => s.removeAccount);

  const [open,      setOpen]      = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [ctxMenu,   setCtxMenu]   = useState(null);
  const [qrRelogin, setQrRelogin] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const handleRightClick = useCallback((e, acc) => {
    e.preventDefault(); e.stopPropagation();
    setCtxMenu({ x: e.clientX, y: e.clientY, account: acc });
  }, []);

  const activeAcc = accounts.find(a => selectedAccountIds.includes(a.accountId));
  const selCount  = selectedAccountIds.length;

  return (
    <div className={styles.accDropWrap} ref={ref}>
      <button className={styles.accTrigger} onClick={() => setOpen(o => !o)}>
        {activeAcc ? (
          activeAcc.avatar
            ? <img src={activeAcc.avatar} alt="" className={styles.accTriggerAvatar} />
            : <div className={styles.accTriggerPlaceholder}>{activeAcc.name?.[0] || "?"}</div>
        ) : (
          <div className={styles.accTriggerPlaceholder}>👤</div>
        )}
        <div className={styles.accTriggerInfo}>
          <span className={styles.accTriggerName}>
            {activeAcc ? activeAcc.name : "Chưa có tài khoản"}
          </span>
          {activeAcc && (
            <span className={styles.accTriggerPhone}>{activeAcc.phone || "—"}</span>
          )}
        </div>
        {selCount > 0 && (
          <span className={styles.accTriggerBadge}>{selCount}/{accounts.length}</span>
        )}
        <span className={styles.accTriggerChevron} style={{ transform: open ? "rotate(180deg)" : "none" }}>▾</span>
      </button>

      {open && (
        <div className={styles.accPanel}>
          <div className={styles.accPanelHead}>
            <span>👤 Tài khoản</span>
            <span className={styles.accPanelCounter}><b>{selCount}</b>/{accounts.length}</span>
          </div>
          {accounts.length > 0 && (
            <div className={styles.accPanelHint}>💡 Chuột phải để xem tùy chọn</div>
          )}
          <div className={styles.accList}>
            {accounts.length === 0 && (
              <div className={styles.accEmpty}>
                <span>👤</span>
                <div>Chưa có tài khoản nào</div>
              </div>
            )}
          
            {accounts.map((acc, i) => {
              const sel = selectedAccountIds.includes(acc.accountId);
              return (
                <div
                  key={acc.accountId}
                  className={`${styles.accRow} ${sel ? styles.accRowSel : ""}`}
                  onClick={() => toggleSelectAccount(acc.accountId)}
                  onContextMenu={(e) => handleRightClick(e, acc)}
                >
                  <input type="checkbox" checked={sel} readOnly className={styles.accCheck}
                    onClick={e => e.stopPropagation()} onChange={() => toggleSelectAccount(acc.accountId)} />
                  <span className={styles.accIdx}>{i + 1}</span>
                  {acc.avatar
                    ? <img src={acc.avatar} alt="" className={styles.accAvatar} />
                    : <div className={styles.accAvatarPH}>{acc.name?.[0] || "?"}</div>
                  }
                  <div className={styles.accInfo}>
                    <span className={styles.accName}>{acc.name}</span>
                    <span className={styles.accPhone}>{acc.phone || "—"}</span>
                  </div>
                  <span className="badge badge-green" style={{ fontSize: 10, padding: "1px 6px" }}>{acc.status}</span>
                </div>
              );
            })}
          </div>
          <div className={styles.accPanelFoot}>
            <button className="btn btn-primary btn-sm" style={{ width: "100%" }}
              onClick={() => { setShowLogin(true); setOpen(false); }}>
              + Thêm tài khoản
            </button>
          </div>
        </div>
      )}

      {showLogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          onClose={() => setShowLogin(false)}
          onSuccess={async () => {
            await fetchAccounts(user.uid);
            onAccountAdded && onAccountAdded();
          }}
        />
      )}
      {qrRelogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          initialStep="qr"
          targetAccount={qrRelogin}
          onClose={() => setQrRelogin(null)}
          onSuccess={async () => {
            await fetchAccounts(user.uid);
            setQrRelogin(null);
          }}
        />
      )}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x} y={ctxMenu.y} account={ctxMenu.account}
          onClose={() => setCtxMenu(null)}
          onRemove={(id) => removeAccount(id)}
          onLoginQr={(acc) => { setQrRelogin(acc); setCtxMenu(null); }}
        />
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   USER BADGE
   ───────────────────────────────────────────── */
function UserBadge() {
  const { user, userInfo, logout } = useAuth();
  const [confirm, setConfirm] = useState(false);
  if (!user) return null;

  const displayName = userInfo?.displayName || user.displayName || user.email?.split("@")[0] || "User";

  let daysLeft = null;
  if (userInfo?.expiresAt) {
    const now     = new Date();
    const expires = userInfo.expiresAt.toDate();
    const diff    = Math.ceil((expires - now) / (1000 * 60 * 60 * 24));
    daysLeft = diff > 0 ? diff : 0;
  }

  return (
    <div className={styles.userBadge}>
      <div className={styles.userBadgeAvatar}>{displayName[0]?.toUpperCase()}</div>
      <div className={styles.userBadgeInfo}>
        <span className={styles.userBadgeName}>{displayName}</span>
        {daysLeft !== null && (
          <span className={styles.userBadgeDays} style={{ color: daysLeft <= 3 ? "#ef4444" : undefined }}>
            Còn {daysLeft} ngày
          </span>
        )}
      </div>
      {!confirm ? (
        <button className={styles.logoutBtn} onClick={() => setConfirm(true)} title="Đăng xuất">⎋</button>
      ) : (
        <div className={styles.logoutConfirm}>
          <span>Đăng xuất?</span>
          <button className={styles.logoutConfirmYes} onClick={logout}>Có</button>
          <button className={styles.logoutConfirmNo} onClick={() => setConfirm(false)}>Không</button>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   PLACEHOLDER
   ───────────────────────────────────────────── */
function ComingSoon({ icon, label }) {
  return (
    <div className={styles.comingSoon}>
      <div className={styles.comingSoonIcon}>{icon}</div>
      <div className={styles.comingSoonTitle}>{label}</div>
      <div className={styles.comingSoonSub}>Tính năng đang phát triển</div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   SIDEBAR
   ───────────────────────────────────────────── */
function Sidebar({ socket, activeNav, activeSub, onNavClick, onSubClick, running, collapsed, onToggle, mobileOpen, onMobileClose, onAccountAdded }) {
  const [expanded, setExpanded] = useState(() => {
    const init = {};
    NAV.forEach(n => { init[n.id] = false; });
    init["group"] = true;
    return init;
  });

  const handleNavClick = (nav) => {
    if (nav.subs?.length > 0) setExpanded(prev => ({ ...prev, [nav.id]: !prev[nav.id] }));
    onNavClick(nav.id);
  };

  const handleSubClick = (navId, subId) => {
    onSubClick(navId, subId);
    onMobileClose();
  };

  return (
    <>
      <div
        className={`${styles.sidebarOverlay} ${mobileOpen ? "" : styles.sidebarOverlayHidden}`}
        onClick={onMobileClose}
      />
      <div className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ""} ${mobileOpen ? styles.sidebarMobileOpen : ""}`}>

        {/* ── LOGO ── */}
        <div className={styles.sidebarLogo}>
          {collapsed ? (
            /* Thu gọn: chỉ hiện logo nhỏ */
            <img
              src={LOGO_SRC}
              alt="Duc Dien Invest"
              style={{ width: 36, height: 36, objectFit: "cover", borderRadius: "50%" }}
            />
          ) : (
            /* Mở rộng: logo + tên */
            <>
              <img
                src={LOGO_SRC}
                alt="Duc Dien Invest"
                style={{ height: 44, width: 44, objectFit: "cover", borderRadius: "50%", flexShrink: 0 }}
              />
              <div className={styles.sidebarLogoText}>
                <div className={styles.sidebarBrand}>MAOFAST</div>
                <div className={styles.sidebarVersion}>Phần mềm tự động Zalo</div>
              </div>
            </>
          )}
          <button className={styles.sidebarToggleBtn} onClick={onToggle} title={collapsed ? "Mở rộng" : "Thu gọn"}>
            {collapsed ? "›" : "‹"}
          </button>
        </div>

        <div className={styles.sidebarNav}>
          {NAV.map(nav => {
            const isOpen   = expanded[nav.id] && !collapsed;
            const isActive = activeNav === nav.id;
            return (
              <div key={nav.id} className={styles.sidebarNavGroup}>
                <button
                  className={`${styles.sidebarItem} ${isActive ? styles.sidebarItemActive : ""}`}
                  onClick={() => handleNavClick(nav)}
                  title={collapsed ? nav.label : undefined}
                >
                  <span className={`${styles.sidebarItemIcon} ${styles[nav.iconClass]}`}>{nav.icon}</span>
                  {!collapsed && (
                    <>
                      <span className={styles.sidebarItemLabel}>{nav.label}</span>
                      {nav.subs?.length > 0 && (
                        <span className={`${styles.sidebarChevron} ${isOpen ? styles.sidebarChevronOpen : ""}`}>›</span>
                      )}
                    </>
                  )}
                </button>
                {isOpen && (
                  <div className={styles.sidebarSubGroup}>
                    {nav.subs.map(sub => (
                      <button
                        key={sub.id}
                        className={`${styles.sidebarSub} ${activeSub === sub.id ? styles.sidebarSubActive : ""}`}
                        onClick={() => handleSubClick(nav.id, sub.id)}
                      >
                        <span className={styles.sidebarSubDot} />
                        <span className={styles.sidebarSubLabel}>{sub.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className={styles.sidebarFooter}>
          {!collapsed && (
            <>
              {running && (
                <div className={styles.runningBadge}>
                  <span className={styles.pulse} />
                  Đang chạy...
                </div>
              )}
              <AccountDropdown socket={socket} onAccountAdded={onAccountAdded} />
              <UserBadge />
            </>
          )}
          {collapsed && running && (
            <div className={styles.runningDot} title="Đang chạy...">
              <span className={styles.pulse} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ─────────────────────────────────────────────
   MAIN APP
   ───────────────────────────────────────────── */
function MainApp() {
  const socket          = useSocket();
  const fetchAccounts   = useStore((s) => s.fetchAccounts);
  const loadBatchConfig = useStore((s) => s.loadBatchConfig);
  const running         = useStore((s) => s.running);
  const { user }        = useAuth();

  const [activeNav,  setActiveNav]  = useState("group");
  const [activeSub,  setActiveSub]  = useState("group-interact");
  const [collapsed,  setCollapsed]  = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (user?.uid) fetchAccounts(user.uid);
  }, [user?.uid, fetchAccounts]);

  useEffect(() => {
    if (user?.uid) loadBatchConfig(user.uid);
  }, [user?.uid, loadBatchConfig]);

  const isMobile = () => window.innerWidth < 640;

  const handleToggle = () => {
    if (isMobile()) setMobileOpen(o => !o);
    else            setCollapsed(c => !c);
  };

  const handleNavClick = (navId) => {
    const nav = NAV.find(n => n.id === navId);
    setActiveNav(navId);
    if (nav?.subs?.length) setActiveSub(nav.subs[0].id);
  };

  const handleSubClick = (navId, subId) => {
    setActiveNav(navId);
    setActiveSub(subId);
  };

  const handleAccountAdded = () => {
    setActiveNav("account");
    setActiveSub("account-list");
  };

  const currentNavObj = NAV.find(n => n.id === activeNav);
  const currentSubObj = currentNavObj?.subs?.find(s => s.id === activeSub);

  const renderContent = () => {
    switch (activeSub) {
      case "account-list":      return <AccountListPanel socket={socket} onAccountAdded={handleAccountAdded} />;
      case "group-interact":    return <GroupInteraction socket={socket} />;
      case "group-link":        return <ComingSoon icon="🔗" label="Tương tác với link nhóm" />;
      case "msg-phone":         return <MessageByPhone   socket={socket} />;
      case "msg-friends":       return <MessageByFriends socket={socket} />;
      case "msg-group":         return <MessageByGroup   socket={socket} />;
      case "friend-add":        return <ComingSoon icon="➕" label="Kết bạn" />;
      case "friend-manage":     return <ComingSoon icon="📂" label="Quản lý kết bạn" />;
      case "util-search-group": return <GroupSearch />;
      case "zalo-browser":      return <ZaloBrowser />;
      default:                  return null;
    }
  };

  return (
    <div className={styles.app}>
      <Sidebar
        socket={socket}
        activeNav={activeNav}
        activeSub={activeSub}
        onNavClick={handleNavClick}
        onSubClick={handleSubClick}
        running={running}
        collapsed={collapsed}
        onToggle={handleToggle}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        onAccountAdded={handleAccountAdded}
      />

      <div className={styles.mainArea}>
        <div className={styles.topBar}>
          <button className={styles.topBarToggle} onClick={handleToggle} title="Menu">☰</button>
          <div className={styles.breadcrumb}>
            <span className={styles.breadcrumbNav}>{currentNavObj?.icon} {currentNavObj?.label}</span>
            {currentSubObj && (
              <>
                <span className={styles.breadcrumbSep}>›</span>
                <span className={styles.breadcrumbSub}>{currentSubObj.label}</span>
              </>
            )}
          </div>
        </div>
        <div className={styles.content}>
          {renderContent()}
        </div>
      </div>

      <ToastContainer />
    </div>
  );
}

/* ─────────────────────────────────────────────
   AUTH GATE
   ───────────────────────────────────────────── */
function AppContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{
        minHeight: "100vh", background: "#0d0d14",
        display: "flex", alignItems: "center", justifyContent: "center",
        flexDirection: "column", gap: 14,
      }}>
        <div style={{
          width: 32, height: 32,
          border: "3px solid rgba(255,255,255,0.1)",
          borderTopColor: "#0084ff",
          borderRadius: "50%",
          animation: "spin 0.7s linear infinite",
        }} />
        <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 13 }}>Đang tải...</span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!user) return <LoginPage />;
  return <MainApp />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

/* ─────────────────────────────────────────────
   ACCOUNT LIST PANEL
   ───────────────────────────────────────────── */
function AccountListPanel({ socket, onAccountAdded }) {
  const { user }            = useAuth();
  const accounts            = useStore((s) => s.accounts);
  const selectedAccountIds  = useStore((s) => s.selectedAccountIds);
  const toggleSelectAccount = useStore((s) => s.toggleSelectAccount);
  const fetchAccounts       = useStore((s) => s.fetchAccounts);
  const removeAccount       = useStore((s) => s.removeAccount);

  const [showLogin, setShowLogin] = useState(false);
  const [ctxMenu,   setCtxMenu]   = useState(null);
  const [qrRelogin, setQrRelogin] = useState(null);

  const handleRightClick = useCallback((e, acc) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, account: acc });
  }, []);

  const allSelected = accounts.length > 0 && selectedAccountIds.length === accounts.length;
  const toggleAll   = () => accounts.forEach(a => {
    const sel = selectedAccountIds.includes(a.accountId);
    if (allSelected ? sel : !sel) toggleSelectAccount(a.accountId);
  });

  return (
    <div className={styles.accountPage}>
      <div className={styles.accountPageHeader}>
        <div className={styles.accountPageTitle}>👤 Danh sách tài khoản</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "var(--text3)" }}>
            <b>{selectedAccountIds.length}</b>/{accounts.length} đã chọn
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => setShowLogin(true)}>
            + Thêm tài khoản
          </button>
        </div>
      </div>

      {accounts.length > 0 && (
        <div className={styles.accountPageHint}>💡 Chuột phải lên tài khoản để xem tùy chọn</div>
      )}

      <div className={styles.accountPageTable}>
        <table className={styles.accTable}>
          <thead>
            <tr>
              <th style={{ width: 32 }}><input type="checkbox" checked={allSelected} onChange={toggleAll} /></th>
              <th style={{ width: 36 }}>#</th>
              <th style={{ width: 40 }}>Ảnh</th>
              <th>Tên</th>
              <th style={{ width: 130 }}>SĐT</th>
              <th style={{ width: 80 }}>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {accounts.length === 0 && (
              <tr>
                <td colSpan={6} className={styles.accTableEmpty}>
                  <div>👤</div>
                  <div style={{ marginBottom: 12, color: "var(--text3)", fontSize: 13 }}>Chưa có tài khoản nào</div>
                  <button className="btn btn-primary btn-sm" onClick={() => setShowLogin(true)}>+ Thêm tài khoản</button>
                </td>
              </tr>
            )}
            {accounts.map((acc, i) => {
              const sel = selectedAccountIds.includes(acc.accountId);
              return (
                <tr
                  key={acc.accountId}
                  className={sel ? styles.accTableRowSel : ""}
                  onContextMenu={(e) => handleRightClick(e, acc)}
                  onClick={() => toggleSelectAccount(acc.accountId)}
                >
                  <td onClick={e => e.stopPropagation()}>
                    <input type="checkbox" checked={sel} onChange={() => toggleSelectAccount(acc.accountId)} />
                  </td>
                  <td style={{ fontSize: 12, color: "var(--text3)", textAlign: "center" }}>{i + 1}</td>
                  <td>
                    {acc.avatar
                      ? <img src={acc.avatar} alt="" className={styles.accTableAvatar} />
                      : <div className={styles.accTableAvatarPH}>{acc.name?.[0] || "?"}</div>
                    }
                  </td>
                  <td><div className={styles.accTableName}>{acc.name}</div></td>
                  <td style={{ fontSize: 12, color: "var(--text2)", fontFamily: "monospace" }}>{acc.phone || "—"}</td>
                  <td><span className="badge badge-green">{acc.status}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showLogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          onClose={() => setShowLogin(false)}
          onSuccess={async () => {
            await fetchAccounts(user.uid);
            onAccountAdded && onAccountAdded();
          }}
        />
      )}
      {qrRelogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          initialStep="qr"
          targetAccount={qrRelogin}
          onClose={() => setQrRelogin(null)}
          onSuccess={async () => {
            await fetchAccounts(user.uid);
            setQrRelogin(null);
          }}
        />
      )}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x} y={ctxMenu.y} account={ctxMenu.account}
          onClose={() => setCtxMenu(null)}
          onRemove={(id) => removeAccount(id)}
          onLoginQr={(acc) => { setQrRelogin(acc); setCtxMenu(null); }}
        />
      )}
    </div>
  );
}